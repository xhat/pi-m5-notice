---
name: m5-notice
description: Send a manual notice to the M5Stack screen/speaker over MQTT, or inspect the automatic Pi task-completion notice settings. Use when the user asks to notify, alert, ping, or send a message to the M5 device. Automatic task-completion notices are handled by the m5-notice extension; do not send one manually after every task.
---

# M5 notice

This skill is for **manual** notices. The `pi-m5-notice` extension already sends
automatic notices when a task with tool calls settles (success, error aborted,
or waiting for confirmation).

## Preferred: use the tool

Call the `m5_notify` tool with:

```json
{
  "title": "部署完成",
  "text": "服务已经上线，版本 v1.2.3",
  "sound": "success",
  "color": "green"
}
```

Use it only when the user explicitly asks to notify/send a message to the M5.
Do not call it after every task; that would duplicate the automatic notices.

## Fallback: CLI

```bash
m5-notice --text "服务已经上线" --title "部署完成" --sound success --color green
m5-notice test
```

If the CLI is not on PATH, run `bin/m5-notice.js` from the installed package
directory (the package cache is under `~/.pi/agent`), or prefer the `m5_notify`
tool.

## Fields

- `text`: UTF-8, max 599 bytes.
- `title`: max 47 bytes.
- `sound`: `chime`, `alert`, `success`, `error`, `doorbell`, `ping`, or a
  custom `/sounds/<name>.wav`.
- `color`: `green`, `cyan`, `yellow`, `orange`, `red`, `purple`, `white`.
- `volume`: 0–255; 0 = device setting.
- `repeat`: 1–3.
- `retain`: never use retained messages for notices.

The full protocol is in [docs/protocol.md](../../docs/protocol.md).

## Automatic notices

Current behavior:

- Only tasks that actually used tools are notified (pure chat is ignored).
- Success → `success` / green.
- Failure → `error` / red.
- Aborted → `alert` / orange.
- Waiting for confirmation → `ping` / cyan.
- Summary text is capped at 100 Unicode characters.

Commands:

```text
/m5-notice status
/m5-notice test
/m5-notice on
/m5-notice off
/m5-notice mode meaningful|all|errors-only|off
/m5-notice summary short|none
```

Privacy: the current broker is anonymous and unencrypted. Avoid putting
secrets or long code excerpts in manual notices.
