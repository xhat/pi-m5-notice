# pi-m5-notice

Pi extension that sends an M5Stack notice when a **meaningful task** finishes,
plus a manual `m5_notify` tool and CLI.

- Trigger: `agent_settled` (after retries, compaction, queued work; not `agent_end`)
- Only tasks with actual tool calls (pure chat is ignored)
- Notifies on success, failure, abort, and "waiting for confirmation"
- Summary is capped at **20 Unicode characters**
- Direct MQTT (no webhook / extra service)
- Manual tool + CLI retained for on-demand notices
- Pluggable future transports: `src/mqtt.js` is isolated

## Install

```bash
# install on this machine (once per machine)
pi install git:github.com/xhat/pi-m5-notice@v0.1.3

# or track the latest main branch
pi install git:github.com/xhat/pi-m5-notice@main

# local development without installing
pi -e ./pi-m5-notice
```

Reload the current session after installing (`/reload`) or start a new Pi session.

The package is global when installed without `-l`, so it applies to every project.
Install once per machine; every new Pi session on that machine loads it automatically.

## Config

### Defaults vs local config

- **No config file**: uses the defaults in `src/config.js` (currently
  `broker.emqx.io`).
- **With `~/.pi/agent/m5-notice.json`**: values in that file override the
  defaults. This file is per-machine, ignored by git, and never included in the
  package/repository.
- `m5-notice.example.json` is only a template; it uses the default broker.

To create a local config, copy the template **only if you do not already have one**:

```bash
mkdir -p ~/.pi/agent
test -e ~/.pi/agent/m5-notice.json || \
  curl -fsSL https://raw.githubusercontent.com/xhat/pi-m5-notice/v0.1.3/m5-notice.example.json \
    -o ~/.pi/agent/m5-notice.json
chmod 600 ~/.pi/agent/m5-notice.json
```

Do not overwrite an existing local config; it may point at a private broker.

Defaults:

```json
{
  "enabled": true,
  "mode": "meaningful",
  "minToolCalls": 1,
  "minDurationMs": 0,
  "summary": "short",
  "maxSummaryChars": 20,
  "notifyOnError": true,
  "notifyOnAbort": true,
  "notifyOnWaiting": true,
  "titlePrefix": "Pi",
  "volume": 0,
  "mqtt": {
    "host": "broker.emqx.io",
    "port": 1883,
    "username": "",
    "password": "",
    "topic": "m5/notice",
    "clientIdPrefix": "pi-m5-notice"
  }
}
```

Environment overrides (optional):

```text
M5_NOTICE_HOST
M5_NOTICE_PORT
M5_NOTICE_TOPIC
M5_NOTICE_USERNAME
M5_NOTICE_PASSWORD
M5_NOTICE_ENABLED
M5_NOTICE_MODE
M5_NOTICE_SUMMARY
M5_NOTICE_MAX_SUMMARY_CHARS
M5_NOTICE_DEBUG=1
```

`volume: 0` means "use the device setting" (currently 170).

## What gets sent

| State | Title | Sound | Color |
|---|---|---|---|
| Completed | `Pi · <project> 完成` | `success` | green |
| Failed | `Pi · <project> 失败` | `error` | red |
| Aborted | `Pi · <project> 已中止` | `alert` | orange |
| Waiting for input | `Pi · <project> 等待确认` | `ping` | cyan |

Text example:

```text
修复登录问题
```

The text is capped at 20 Unicode code points (Chinese character = 1).
Code fences and Markdown links are stripped from the summary. The title still
carries the project and status, e.g. `Pi · m5stack 完成`.

Meaningful = at least one tool call (`read`, `bash`, `edit`, `write`, `web_search`, ...).
`m5_notify` itself does not count, so manually sending a notice never triggers a
second automatic notice.

Failures and aborts are notified even if no tool ran, because they are still
useful status events.

## Commands

```text
/m5-notice status
/m5-notice test
/m5-notice on
/m5-notice off
/m5-notice mode meaningful|all|errors-only|off
/m5-notice summary short|none
/m5-notice reload
```

`on/off/mode/summary` are runtime overrides for the current Pi process.
Edit `~/.pi/agent/m5-notice.json` for persistent defaults.

## Manual tool

`m5_notify` is registered for the model:

```json
{
  "text": "服务已经上线",
  "title": "部署完成",
  "sound": "success",
  "color": "green"
}
```

Use it only when the user explicitly asks to send a notification. The extension
already handles automatic task completion.

## CLI

```bash
node bin/m5-notice.js --text "服务已经上线" --sound success --color green
node bin/m5-notice.js test
node bin/m5-notice.js --text "..." --dry-run
```

If installed via a package manager that links bins, use `m5-notice ...`.

## Privacy

The default broker (`broker.emqx.io:1883`) is a **public EMQX test broker**:
anonymous, unencrypted, and `m5/notice` is a global topic. Anyone can subscribe
or publish there, and automatic notices include a short task summary.

Do not send secrets or sensitive task summaries through it. For production,
point `mqtt.host` at a private broker with ACLs and use a unique topic. The
firmware does not support TLS/8883.

## Test

```bash
cd pi-m5-notice
node --test
node bin/m5-notice.js test
```

End-to-end extension test (uses a real tool and sends a real notice):

```bash
pi --no-session -e git:github.com/xhat/pi-m5-notice@v0.1.3 \
  --tools bash -p "Use the bash tool to run: echo m5-notice-extension-test"
```

## Files

```text
extensions/m5-notice.js   agent_settled hook, m5_notify tool, /m5-notice command
src/config.js             defaults + config loader
src/mqtt.js               minimal MQTT 3.1.1 publisher
src/format.js             summary cleanup, 20-char cap, title byte cap
src/send.js               JSON payload + publish
bin/m5-notice.js          manual CLI
skills/m5-notice/SKILL.md manual usage skill
```

Full MQTT protocol: [docs/protocol.md](docs/protocol.md).
