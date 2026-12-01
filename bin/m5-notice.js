#!/usr/bin/env node
/**
 * Manual M5 notice CLI. Other agents can call this instead of implementing MQTT.
 *
 *   m5-notice --text "部署完成" --sound success --color green
 *   m5-notice test
 *   m5-notice --text "..." --dry-run
 */
import { loadConfig } from "../src/config.js";
import { buildManualNotice } from "../src/format.js";
import { sendNotice } from "../src/send.js";

const HELP = `M5 notice CLI

Usage:
  m5-notice --text <text> [options]
  m5-notice test

Options:
  --text <text>       Notice body (UTF-8, max 599 bytes)
  --title <text>      Title (max 47 bytes)
  --sound <name>      chime | alert | success | error | doorbell | ping | file
  --color <name>      green | cyan | yellow | orange | red | purple | white
  --volume <0-255>    0 = device setting
  --repeat <1-3>
  --host <host>       Override MQTT broker host
  --port <port>       Override MQTT port
  --topic <topic>     Override topic (default m5/notice)
  --timeout <ms>      MQTT timeout (default 2500)
  --dry-run           Print the JSON payload without publishing
  --help              Show this help

Config: ~/.pi/agent/m5-notice.json (or PI_CODING_AGENT_DIR)
Env: M5_NOTICE_HOST, M5_NOTICE_PORT, M5_NOTICE_TOPIC, M5_NOTICE_USERNAME,
     M5_NOTICE_PASSWORD, M5_NOTICE_ENABLED, M5_NOTICE_MODE
`;

function parse(argv) {
  const out = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const token = argv[i];
    if (!token.startsWith("--")) {
      out._.push(token);
      continue;
    }
    const key = token.slice(2);
    if (key === "help" || key === "dry-run") {
      out[key] = true;
      continue;
    }
    const value = argv[++i];
    if (value === undefined) throw new Error(`missing value for --${key}`);
    out[key] = value;
  }
  return out;
}

function number(value, fallback) {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

async function main() {
  const args = parse(process.argv.slice(2));
  if (args.help || args._[0] === "help") {
    process.stdout.write(HELP);
    return;
  }

  const cfg = loadConfig();
  const mqtt = cfg["mqtt"] || {};
  if (args.host) mqtt.host = String(args.host);
  if (args.port) mqtt.port = number(args.port, mqtt.port);
  if (args.topic) mqtt.topic = String(args.topic);

  let input;
  if (args._[0] === "test") {
    input = {
      title: "Pi 测试",
      text: "M5 通知 CLI 工作正常",
      sound: "ping",
      color: "cyan",
    };
  } else {
    if (!args.text) throw new Error("--text is required (or use `m5-notice test`)");
    input = {
      text: args.text,
      title: args.title,
      sound: args.sound,
      color: args.color,
      volume: args.volume !== undefined ? number(args.volume, 0) : undefined,
      repeat: args.repeat !== undefined ? number(args.repeat, 1) : undefined,
    };
  }

  const notice = buildManualNotice(cfg, input);
  if (args["dry-run"]) {
    process.stdout.write(
      `${JSON.stringify({ topic: mqtt.topic || "m5/notice", payload: notice }, null, 2)}\n`,
    );
    return;
  }

  const timeoutMs = number(args.timeout, 2500);
  await sendNotice(cfg, notice, timeoutMs);
  process.stdout.write(
    `sent to ${mqtt.topic || "m5/notice"} via ${mqtt.host}:${mqtt.port}\n`,
  );
}

main().catch((error) => {
  console.error(`m5-notice: ${error?.message || error}`);
  process.exitCode = 1;
});
