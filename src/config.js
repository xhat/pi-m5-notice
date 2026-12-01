import fs from "node:fs";
import os from "node:os";
import path from "node:path";

/** Directory Pi uses for global settings/extensions. */
export const AGENT_DIR =
  process.env.PI_CODING_AGENT_DIR || path.join(os.homedir(), ".pi", "agent");

export const CONFIG_PATH = path.join(AGENT_DIR, "m5-notice.json");

/**
 * Defaults match the current M5Stack / api.md.
 * All values can be overridden in ~/.pi/agent/m5-notice.json or via env.
 */
export const DEFAULTS = {
  enabled: true,
  mode: "meaningful", // meaningful | all | errors-only | off
  minToolCalls: 1,
  minDurationMs: 0,
  summary: "short", // none | short
  maxSummaryChars: 100,
  notifyOnError: true,
  notifyOnAbort: true,
  notifyOnWaiting: true,
  titlePrefix: "Pi",
  volume: 0, // 0 = use the device setting
  mqtt: {
    host: "broker.emqx.io",
    port: 1883,
    username: "",
    password: "",
    topic: "m5/notice",
    clientIdPrefix: "pi-m5-notice",
  },
  sounds: {
    success: "success",
    error: "error",
    aborted: "alert",
    waiting: "ping",
  },
  colors: {
    success: "green",
    error: "red",
    aborted: "orange",
    waiting: "cyan",
  },
};

function isObject(v) {
  return v !== null && typeof v === "object" && !Array.isArray(v);
}

function merge(base, override) {
  if (!isObject(base)) return override;
  const out = { ...base };
  if (!isObject(override)) return out;
  for (const [key, value] of Object.entries(override)) {
    out[key] = isObject(value) && isObject(out[key]) ? merge(out[key], value) : value;
  }
  return out;
}

function envBool(name) {
  const value = process.env[name];
  if (value === undefined) return undefined;
  return !["0", "false", "off", "no", ""].includes(value.toLowerCase());
}

function envInt(name) {
  const value = process.env[name];
  if (value === undefined || value === "") return undefined;
  const n = Number(value);
  return Number.isFinite(n) ? n : undefined;
}

function clampInt(value, min, max, fallback) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, Math.trunc(n)));
}

function normalizeBool(value, fallback) {
  if (typeof value === "boolean") return value;
  if (typeof value === "string") {
    return !["0", "false", "off", "no", ""].includes(value.toLowerCase());
  }
  return fallback;
}

function normalizeMode(value) {
  return ["meaningful", "all", "errors-only", "off"].includes(value)
    ? value
    : DEFAULTS.mode;
}

function normalizeSummary(value) {
  return value === "none" ? "none" : "short";
}

/** Load and sanitize the user config. Missing/broken config falls back to defaults. */
export function loadConfig() {
  let user = {};
  try {
    user = JSON.parse(fs.readFileSync(CONFIG_PATH, "utf8"));
  } catch {
    // missing or invalid config: defaults are intentional
  }

  const cfg = merge(DEFAULTS, isObject(user) ? user : {});
  const m = cfg["mqtt"] || (cfg["mqtt"] = { ...DEFAULTS.mqtt });

  // Environment overrides are useful for one-off test runs.
  if (process.env.M5_NOTICE_HOST) m.host = process.env.M5_NOTICE_HOST;
  if (envInt("M5_NOTICE_PORT") !== undefined) m.port = envInt("M5_NOTICE_PORT");
  if (process.env.M5_NOTICE_TOPIC) m.topic = process.env.M5_NOTICE_TOPIC;
  if (process.env.M5_NOTICE_USERNAME !== undefined)
    m.username = process.env.M5_NOTICE_USERNAME;
  if (process.env.M5_NOTICE_PASSWORD !== undefined)
    m.password = process.env.M5_NOTICE_PASSWORD;
  if (envBool("M5_NOTICE_ENABLED") !== undefined)
    cfg.enabled = envBool("M5_NOTICE_ENABLED");
  if (process.env.M5_NOTICE_MODE) cfg.mode = process.env.M5_NOTICE_MODE;
  if (process.env.M5_NOTICE_SUMMARY) cfg.summary = process.env.M5_NOTICE_SUMMARY;
  if (envInt("M5_NOTICE_MAX_SUMMARY_CHARS") !== undefined)
    cfg.maxSummaryChars = envInt("M5_NOTICE_MAX_SUMMARY_CHARS");

  m.host = String(m.host || DEFAULTS.mqtt.host).trim();
  m.port = clampInt(m.port, 1, 65535, DEFAULTS.mqtt.port);
  m.topic = String(m.topic || DEFAULTS.mqtt.topic).trim().replace(/\/+$/, "");
  m.clientIdPrefix = String(m.clientIdPrefix || DEFAULTS.mqtt.clientIdPrefix);
  m.username = String(m.username || "");
  m.password = String(m.password || "");

  cfg.mode = normalizeMode(cfg.mode);
  cfg.summary = normalizeSummary(cfg.summary);
  cfg.maxSummaryChars = clampInt(cfg.maxSummaryChars, 20, 599, 100);
  cfg.minToolCalls = clampInt(cfg.minToolCalls, 0, 1000, 1);
  cfg.minDurationMs = clampInt(cfg.minDurationMs, 0, 24 * 3600 * 1000, 0);
  cfg.volume = clampInt(cfg.volume, 0, 255, 0);
  cfg.titlePrefix = String(cfg.titlePrefix || "Pi");
  cfg.enabled = normalizeBool(cfg.enabled, true);
  cfg.notifyOnError = normalizeBool(cfg.notifyOnError, true);
  cfg.notifyOnAbort = normalizeBool(cfg.notifyOnAbort, true);
  cfg.notifyOnWaiting = normalizeBool(cfg.notifyOnWaiting, true);

  return cfg;
}

/** Config + one-process runtime overrides (commands toggle these). */
export function effectiveConfig(runtime = {}) {
  const cfg = loadConfig();
  if (runtime.enabled !== undefined) cfg.enabled = runtime.enabled;
  if (runtime.mode !== undefined) cfg.mode = normalizeMode(runtime.mode);
  if (runtime.summary !== undefined) cfg.summary = normalizeSummary(runtime.summary);
  return cfg;
}
