import assert from "node:assert/strict";
import test from "node:test";
import { isMeaningful, shouldNotify, statusFor } from "../src/policy.js";
import { DEFAULTS } from "../src/config.js";

const baseCfg = {
  ...DEFAULTS,
  enabled: true,
  mode: "meaningful",
  notifyOnError: true,
  notifyOnAbort: true,
  notifyOnWaiting: true,
  minToolCalls: 1,
  minDurationMs: 0,
};

const baseState = {
  toolCalls: 1,
  lastOutcome: "completed",
  lastAssistantText: "已完成",
  lastError: "",
};

test("completed with a tool is meaningful", () => {
  assert.equal(statusFor(baseState, { aborted: false }), "completed");
  assert.equal(isMeaningful(baseCfg, baseState, 1000), true);
  assert.equal(shouldNotify(baseCfg, "completed", true), true);
});

test("pure chat is not meaningful", () => {
  const state = { ...baseState, toolCalls: 0 };
  assert.equal(isMeaningful(baseCfg, state, 5000), false);
  assert.equal(shouldNotify(baseCfg, "completed", false), false);
});

test("failure and abort notify even without tools", () => {
  const state = { ...baseState, toolCalls: 0, lastOutcome: "error" };
  assert.equal(statusFor(state, { aborted: false }), "error");
  assert.equal(shouldNotify(baseCfg, "error", false), true);
  assert.equal(statusFor({ ...state, lastOutcome: "aborted" }, { aborted: true }), "aborted");
  assert.equal(shouldNotify(baseCfg, "aborted", false), true);
});

test("waiting is detected and can be disabled", () => {
  const state = { ...baseState, lastAssistantText: "需要我继续吗？" };
  assert.equal(statusFor(state, { aborted: false }), "waiting");
  assert.equal(shouldNotify(baseCfg, "waiting", true), true);
  assert.equal(
    shouldNotify({ ...baseCfg, notifyOnWaiting: false }, "waiting", true),
    false,
  );
});

test("errors-only mode skips successful tasks", () => {
  assert.equal(shouldNotify({ ...baseCfg, mode: "errors-only" }, "completed", true), false);
  assert.equal(shouldNotify({ ...baseCfg, mode: "errors-only" }, "error", false), true);
});

test("disabled / off suppress everything", () => {
  assert.equal(shouldNotify({ ...baseCfg, enabled: false }, "error", false), false);
  assert.equal(shouldNotify({ ...baseCfg, mode: "off" }, "aborted", false), false);
});
