import { Type } from "typebox";
import { CONFIG_PATH, effectiveConfig } from "../src/config.js";
import { sendNotice } from "../src/send.js";
import { isMeaningful, shouldNotify, statusFor } from "../src/policy.js";
import {
  buildAutoNotice,
  buildManualNotice,
  cleanSummary,
  extractText,
  looksLikeWaiting,
} from "../src/format.js";

const DEBUG = process.env.M5_NOTICE_DEBUG === "1";

function log(...args) {
  if (DEBUG) console.log("[m5-notice]", ...args);
}

function errorLog(...args) {
  console.error("[m5-notice]", ...args);
}

function newState() {
  return {
    startedAt: 0,
    toolCalls: 0,
    toolErrors: 0,
    lastOutcome: "completed",
    lastAssistantText: "",
    lastUserText: "",
    lastError: "",
  };
}

function resetState(state) {
  state.startedAt = 0;
  state.toolCalls = 0;
  state.toolErrors = 0;
  state.lastOutcome = "completed";
  state.lastAssistantText = "";
  state.lastUserText = "";
  state.lastError = "";
}

function lastAssistantFromMessages(messages) {
  if (!Array.isArray(messages)) return undefined;
  for (let i = messages.length - 1; i >= 0; i--) {
    if (messages[i]?.role === "assistant") return messages[i];
  }
  return undefined;
}

function parseCommandArgs(args) {
  return String(args || "")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
}

export default function (pi) {
  const state = newState();
  const runtime = {
    enabled: undefined,
    mode: undefined,
    summary: undefined,
  };
  let lastSettledAt = 0;
  let lastErrorNotifyAt = 0;

  pi.on("session_start", async () => {
    resetState(state);
    lastSettledAt = 0;
    log("loaded; config", CONFIG_PATH);
  });

  pi.on("before_agent_start", async (event) => {
    if (event.messageType === "user" && event.prompt) {
      state.lastUserText = String(event.prompt);
    }
  });

  pi.on("agent_start", async () => {
    if (!state.startedAt) state.startedAt = Date.now();
  });

  pi.on("tool_execution_end", async (event) => {
    if (event.toolName === "m5_notify") return; // manual notices don't count as "work"
    state.toolCalls++;
    if (event.isError) state.toolErrors++;
  });

  pi.on("turn_end", async (event) => {
    if (event.outcome) state.lastOutcome = event.outcome;
    const text = extractText(event.message?.content).trim();
    if (text) state.lastAssistantText = text;
  });

  pi.on("agent_end", async (event) => {
    const msg = lastAssistantFromMessages(event.messages);
    if (!msg) return;
    const text = extractText(msg.content).trim();
    if (text) state.lastAssistantText = text;
    if (msg.stopReason === "error") {
      state.lastOutcome = "error";
      if (msg.errorMessage) state.lastError = String(msg.errorMessage);
    } else if (msg.stopReason === "aborted") {
      state.lastOutcome = "aborted";
    }
  });

  pi.on("agent_settled", async (event, ctx) => {
    const cfg = effectiveConfig(runtime);
    const now = Date.now();
    const durationMs = state.startedAt ? now - state.startedAt : 0;
    const status = statusFor(state, event);
    const meaningful = isMeaningful(cfg, state, durationMs);

    if (now - lastSettledAt < 1200) {
      resetState(state);
      return;
    }
    lastSettledAt = now;

    if (!shouldNotify(cfg, status, meaningful)) {
      log("skip", { status, meaningful, toolCalls: state.toolCalls, mode: cfg.mode });
      resetState(state);
      return;
    }

    let summary = cleanSummary(state.lastAssistantText);
    if (!summary) summary = cleanSummary(state.lastUserText);
    if (!summary) summary = cleanSummary(state.lastError);
    const notice = buildAutoNotice({
      cfg,
      status,
      project: ctx.cwd,
      summary,
      durationMs,
      toolCalls: state.toolCalls,
      errorText: state.lastError,
    });

    log("notify", { status, notice, toolCalls: state.toolCalls, durationMs });
    try {
      await sendNotice(cfg, notice);
    } catch (error) {
      errorLog("send failed:", error?.message || error);
      const now = Date.now();
      if (ctx.hasUI && now - lastErrorNotifyAt > 60000) {
        lastErrorNotifyAt = now;
        ctx.ui.notify(`M5 通知失败: ${error?.message || error}`, "error");
      }
    } finally {
      resetState(state);
    }
  });

  pi.registerTool({
    name: "m5_notify",
    label: "M5 Notify",
    description:
      "Send a custom notice to the M5Stack screen and speaker via MQTT. Use only when the user explicitly asks to send a notification; automatic task-completion notices are handled separately.",
    promptSnippet: "Send a custom notice to the M5Stack display/speaker",
    promptGuidelines: [
      "Use m5_notify only when the user explicitly asks to notify/send a message to the M5; do not call it after every task.",
      "Automatic task-completion notifications are handled by the extension.",
    ],
    parameters: Type.Object({
      text: Type.String({ description: "Notice body, UTF-8, max 599 bytes" }),
      title: Type.Optional(Type.String({ description: "Short title, max 47 bytes" })),
      sound: Type.Optional(
        Type.String({
          description:
            "chime | alert | success | error | doorbell | ping, or /sounds file name",
        }),
      ),
      color: Type.Optional(
        Type.String({
          description:
            "green | cyan | yellow | orange | red | purple | white, or RGB565 integer",
        }),
      ),
      volume: Type.Optional(Type.Number({ minimum: 0, maximum: 255 })),
      repeat: Type.Optional(Type.Number({ minimum: 1, maximum: 3 })),
    }),
    async execute(_toolCallId, params) {
      const cfg = effectiveConfig(runtime);
      const notice = buildManualNotice(cfg, params);
      if (!notice.text) {
        return {
          content: [{ type: "text", text: "M5 notice failed: text is empty" }],
          details: {},
          isError: true,
        };
      }
      try {
        await sendNotice(cfg, notice, 3000);
        return {
          content: [
            {
              type: "text",
              text: `M5 通知已发送：${notice.text.slice(0, 60)}`,
            },
          ],
          details: { topic: cfg["mqtt"]?.topic, sound: notice.sound },
        };
      } catch (error) {
        return {
          content: [
            {
              type: "text",
              text: `M5 通知失败：${error?.message || error}`,
            },
          ],
          details: {},
          isError: true,
        };
      }
    },
  });

  pi.registerCommand("m5-notice", {
    description: "M5 自动通知：status | on | off | test | mode | summary | reload",
    handler: async (args, ctx) => {
      const cfg = effectiveConfig(runtime);
      const parts = parseCommandArgs(args);
      const cmd = parts[0] || "status";

      if (cmd === "on" || cmd === "off") {
        runtime.enabled = cmd === "on";
        ctx.ui.notify(`M5 自动通知：${runtime.enabled ? "开启" : "关闭"}`, "info");
        return;
      }

      if (cmd === "mode") {
        const mode = parts[1];
        if (!["meaningful", "all", "errors-only", "off"].includes(mode)) {
          ctx.ui.notify("用法：/m5-notice mode meaningful|all|errors-only|off", "warning");
          return;
        }
        runtime.mode = mode;
        ctx.ui.notify(`M5 通知模式：${mode}`, "info");
        return;
      }

      if (cmd === "summary") {
        const summary = parts[1];
        if (!["short", "none"].includes(summary)) {
          ctx.ui.notify("用法：/m5-notice summary short|none", "warning");
          return;
        }
        runtime.summary = summary;
        ctx.ui.notify(`M5 摘要：${summary}`, "info");
        return;
      }

      if (cmd === "reload") {
        runtime.enabled = undefined;
        runtime.mode = undefined;
        runtime.summary = undefined;
        ctx.ui.notify(`已重新读取 ${CONFIG_PATH}`, "info");
        return;
      }

      if (cmd === "test") {
        const notice = buildManualNotice(cfg, {
          title: "Pi 测试",
          text: "M5 通知扩展工作正常",
          sound: "ping",
          color: "cyan",
        });
        try {
          await sendNotice(cfg, notice, 3000);
          ctx.ui.notify("M5 测试通知已发送", "info");
        } catch (error) {
          ctx.ui.notify(`M5 测试失败：${error?.message || error}`, "error");
        }
        return;
      }

      if (cmd === "status") {
        ctx.ui.notify(
          [
            `自动通知：${cfg.enabled ? "开" : "关"}`,
            `模式：${cfg.mode}`,
            `摘要：${cfg.summary}（≤${cfg.maxSummaryChars} 字）`,
            `Broker：${cfg["mqtt"]?.host}:${cfg["mqtt"]?.port}`,
            `Topic：${cfg["mqtt"]?.topic}`,
          ].join("\n"),
          "info",
        );
        return;
      }

      ctx.ui.notify(
        [
          "用法：/m5-notice <命令>",
          "status | on | off | test",
          "mode meaningful|all|errors-only|off",
          "summary short|none | reload",
        ].join("\n"),
        "info",
      );
    },
  });
}
