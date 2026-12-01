import { looksLikeWaiting } from "./format.js";

/** Classify the settled run. Abort/error win over the "waiting" heuristic. */
export function statusFor(state, event) {
  if (event.aborted) return "aborted";
  if (state.lastOutcome === "aborted") return "aborted";
  if (state.lastOutcome === "error" || state.lastError) return "error";
  if (looksLikeWaiting(state.lastAssistantText)) return "waiting";
  return "completed";
}

/** "Really did work": at least one non-m5_notify tool call. */
export function isMeaningful(cfg, state, durationMs) {
  if (state.toolCalls >= Math.max(1, cfg.minToolCalls)) return true;
  return cfg.minDurationMs > 0 && durationMs >= cfg.minDurationMs;
}

export function shouldNotify(cfg, status, meaningful) {
  if (!cfg.enabled || cfg.mode === "off") return false;
  if (status === "error") return cfg.notifyOnError;
  if (status === "aborted") return cfg.notifyOnAbort;
  if (status === "waiting" && !cfg.notifyOnWaiting) return false;
  if (cfg.mode === "errors-only") return false;
  if (cfg.mode === "all") return true;
  return meaningful;
}
