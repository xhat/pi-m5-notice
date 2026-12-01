# M5 notice protocol

The extension and CLI publish one JSON message per notice to the M5Stack.

## MQTT

| Parameter | Default |
|---|---|
| Broker | `broker.emqx.io` |
| Port | `1883` |
| TLS | no |
| Username | empty |
| Password | empty |
| Topic | `m5/notice` |
| QoS | 0 |
| Retain | false |

The broker config lives in `~/.pi/agent/m5-notice.json` under `mqtt`.
Each publish uses a unique generated Client ID; never reuse the M5 device ID.

## Payload

```json
{
  "title": "Pi · m5stack 完成",
  "text": "完成 · 2m18s · 12 个工具 · 重构固件并通过实机验证",
  "sound": "success",
  "color": "green",
  "volume": 0,
  "repeat": 1
}
```

| Field | Type | Required | Notes |
|---|---|---|---|
| `text` | string | yes | UTF-8; device stores max 599 bytes |
| `title` | string | no | max 47 bytes |
| `sound` | string | no | built-in name or `/sounds/<name>.wav` |
| `color` | string/int | no | name or 16-bit RGB565 |
| `volume` | int | no | 0 = device setting; 1–255 override |
| `repeat` | int | no | 1–3 |

### Sounds

Built-in: `chime`, `alert`, `success`, `error`, `doorbell`, `ping`.

Custom files: `/sounds/<name>.wav` on the device SD card or internal flash.
PCM WAV, 8/16-bit, mono/stereo, recommended ≤2 seconds and ≤320 KB.

### Colors

`green`, `cyan`, `yellow` (`amber`), `red`, `blue`, `purple` (`violet`),
`orange`, `white`, or a 16-bit RGB565 integer.

## Retain

Never publish notices with `retain=true`; the device would replay the last
notice on every reconnect.

## Privacy

`broker.emqx.io` is a public test broker: anonymous, unencrypted, and the
sample topic is global. Anyone can publish/subscribe. Use a private broker/ACL
and a unique topic for real work; the firmware does not support TLS.
