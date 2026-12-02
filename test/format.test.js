import assert from "node:assert/strict";
import test from "node:test";
import {
  buildAutoNotice,
  buildManualNotice,
  cleanSummary,
  extractText,
  formatDuration,
  looksLikeWaiting,
  truncateChars,
  truncateUtf8,
} from "../src/format.js";
import { DEFAULTS } from "../src/config.js";

const cfg = {
  ...DEFAULTS,
  maxSummaryChars: 20,
  summary: "short",
  titlePrefix: "Pi",
  sounds: DEFAULTS.sounds,
  colors: DEFAULTS.colors,
};

test("truncateChars counts Unicode code points", () => {
  const out = truncateChars("中".repeat(200), 100);
  assert.equal(Array.from(out).length, 100);
  assert.ok(out.endsWith("…"));
});

test("auto notice text is capped at 20 characters", () => {
  const notice = buildAutoNotice({
    cfg,
    status: "completed",
    project: "/tmp/very-long-project-name-for-testing",
    summary: "这是一个很长的任务摘要。".repeat(60),
    durationMs: 138000,
    toolCalls: 12,
  });
  assert.ok(Array.from(notice.text).length <= 20, notice.text);
  assert.ok(Buffer.byteLength(notice.title, "utf8") <= 47, notice.title);
  assert.equal(notice.sound, "success");
  assert.equal(notice.color, "green");
  assert.equal(Array.from(notice.text).length, 20);
  assert.ok(notice.text.endsWith("…"));
});

test("auto notice text is the short summary, not a meta line", () => {
  const notice = buildAutoNotice({
    cfg,
    status: "completed",
    project: "/tmp/m5stack",
    summary: "修复登录问题",
    durationMs: 138000,
    toolCalls: 12,
  });
  assert.equal(notice.text, "修复登录问题");
  assert.ok(Array.from(notice.text).length <= 20);
});

test("duration formatting", () => {
  assert.equal(formatDuration(500), "<1s");
  assert.equal(formatDuration(42000), "42s");
  assert.equal(formatDuration(138000), "2m18s");
});

test("waiting detector", () => {
  assert.equal(looksLikeWaiting("需要我继续吗？"), true);
  assert.equal(looksLikeWaiting("是否现在执行？"), true);
  assert.equal(looksLikeWaiting("已完成，文件在 /tmp/x"), false);
});

test("summary cleanup removes code and links", () => {
  const cleaned = cleanSummary("## 完成\n\n```js\nconst x=1;\n```\n[详情](https://example.com) 已通过");
  assert.ok(!cleaned.includes("const x"));
  assert.ok(!cleaned.includes("https://"));
  assert.ok(cleaned.length > 0);
});

test("extractText handles content arrays", () => {
  assert.equal(
    extractText([
      { type: "text", text: "hello" },
      { type: "toolCall", name: "bash" },
      { type: "text", text: "world" },
    ]),
    "hello\nworld",
  );
});

test("manual notice caps title by UTF-8 bytes", () => {
  const notice = buildManualNotice(cfg, {
    title: "很长的标题".repeat(20),
    text: "hello",
  });
  assert.ok(Buffer.byteLength(notice.title, "utf8") <= 47);
  assert.equal(notice.repeat, 1);
});

test("truncateUtf8 keeps byte budget", () => {
  const out = truncateUtf8("中".repeat(100), 47);
  assert.ok(Buffer.byteLength(out, "utf8") <= 47);
});
