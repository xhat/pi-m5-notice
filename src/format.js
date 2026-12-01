import path from "node:path";

export const STATUS_LABELS = {
  completed: "完成",
  error: "失败",
  aborted: "已中止",
  waiting: "等待确认",
};

/** Extract plain text from an AgentMessage content field. */
export function extractText(content) {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  return content
    .filter((part) => part && part.type === "text" && typeof part.text === "string")
    .map((part) => part.text)
    .join("\n");
}

/** Remove Markdown noise and code blocks so the M5 shows a readable summary. */
export function cleanSummary(input) {
  if (!input) return "";
  let text = String(input)
    .replace(/\x1b\[[0-9;?]*[ -/]*[@-~]/g, "")
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "")
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/`([^`]*)`/g, "$1")
    .replace(/!\[[^\]]*]\([^)]*\)/g, "")
    .replace(/\[([^\]]+)]\([^)]*\)/g, "$1")
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/^\s*[-*+]\s+/gm, "")
    .replace(/^\s*>\s?/gm, "")
    .replace(/\r/g, "")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{2,}/g, "\n")
    .trim();
  // Prefer the first non-empty paragraph/line; the device is small.
  const firstBlock = text.split(/\n\s*\n/)[0] || text;
  text = firstBlock.replace(/\s+/g, " ").trim();
  return text;
}

/** Truncate by Unicode code points (Chinese char = 1). */
export function truncateChars(value, maxChars) {
  const chars = Array.from(String(value ?? ""));
  const limit = Math.max(1, Number(maxChars) || 100);
  if (chars.length <= limit) return chars.join("");
  return `${chars.slice(0, limit - 1).join("")}…`;
}

/** Truncate to a UTF-8 byte budget (for the device title field). */
export function truncateUtf8(value, maxBytes) {
  const text = String(value ?? "");
  if (Buffer.byteLength(text, "utf8") <= maxBytes) return text;
  const ellipsis = "…";
  const budget = Math.max(0, maxBytes - Buffer.byteLength(ellipsis, "utf8"));
  let out = "";
  let bytes = 0;
  for (const ch of text) {
    const n = Buffer.byteLength(ch, "utf8");
    if (bytes + n > budget) break;
    out += ch;
    bytes += n;
  }
  return out + ellipsis;
}

export function formatDuration(ms) {
  const total = Math.max(0, Math.floor((Number(ms) || 0) / 1000));
  if (total < 1) return "<1s";
  if (total < 60) return `${Math.floor(total)}s`;
  const minutes = Math.floor(total / 60);
  const seconds = Math.floor(total % 60);
  if (minutes < 60) return seconds ? `${minutes}m${seconds}s` : `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  return `${hours}h${minutes % 60}m`;
}

/** Heuristic: final assistant text is asking the user for confirmation/input. */
export function looksLikeWaiting(input) {
  const text = String(input || "").trim();
  if (!text) return false;
  const tail = text.slice(-120);
  if (/[?？]\s*$/.test(tail)) return true;
  return /(请确认|需要我|是否|要不要|可以吗|要我|确认一下|你看可以|please confirm|should i|do you want|would you like)/i.test(
    tail,
  );
}

function statusSound(cfg, status) {
  return (
    cfg.sounds?.[status] ||
    { completed: "success", error: "error", aborted: "alert", waiting: "ping" }[status]
  );
}

function statusColor(cfg, status) {
  return (
    cfg.colors?.[status] ||
    { completed: "green", error: "red", aborted: "orange", waiting: "cyan" }[status]
  );
}

/**
 * Build the automatic task-completion notice. `text` is guaranteed to be at
 * most cfg.maxSummaryChars Unicode code points (default 100).
 */
export function buildAutoNotice({
  cfg,
  status,
  project,
  summary,
  durationMs,
  toolCalls,
  errorText,
}) {
  const label = STATUS_LABELS[status] || STATUS_LABELS.completed;
  const projectName = truncateUtf8(path.basename(project || "") || "project", 20);
  const title = truncateUtf8(
    `${cfg.titlePrefix || "Pi"} · ${projectName} ${label}`,
    47,
  );

  const meta = [label, formatDuration(durationMs)];
  if (toolCalls > 0) meta.push(`${toolCalls} 个工具`);

  const clean = cfg.summary === "none" ? "" : cleanSummary(summary || errorText || "");
  let text = meta.join(" · ");
  if (clean) text += ` · ${clean}`;
  text = truncateChars(text, cfg.maxSummaryChars || 100);

  return {
    title,
    text,
    sound: statusSound(cfg, status),
    color: statusColor(cfg, status),
    volume: cfg.volume || 0,
    repeat: 1,
  };
}

/** Manual notifications via the m5_notify tool / CLI are not capped at 100 chars. */
export function buildManualNotice(cfg, input) {
  const text = truncateUtf8(String(input.text || ""), 599);
  const title = input.title ? truncateUtf8(String(input.title), 47) : "";
  const sound = String(input.sound || "chime");
  const color = String(input.color || "cyan");
  const volume = Math.max(0, Math.min(255, Number(input.volume ?? cfg.volume ?? 0) || 0));
  const repeat = Math.max(1, Math.min(3, Number(input.repeat ?? 1) || 1));
  return { title, text, sound, color, volume, repeat };
}
