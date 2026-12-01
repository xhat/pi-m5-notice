import { publishMqtt } from "./mqtt.js";

/**
 * Publish one notice to the M5 using the JSON protocol in api.md.
 * `notice` has already been normalized by format.js.
 */
export async function sendNotice(cfg, notice, timeoutMs = 2500) {
  const payload = {
    text: notice.text || "",
    sound: notice.sound || "chime",
    color: notice.color || "cyan",
  };
  if (notice.title) payload.title = notice.title;
  if (Number(notice.volume) > 0) payload.volume = Number(notice.volume);
  if (Number(notice.repeat) > 1) payload.repeat = Number(notice.repeat);

  const mqtt = cfg["mqtt"] || {};
  const json = JSON.stringify(payload);
  await publishMqtt(
    {
      host: mqtt.host,
      port: mqtt.port,
      username: mqtt.username,
      password: mqtt.password,
      topic: mqtt.topic,
      clientIdPrefix: mqtt.clientIdPrefix,
    },
    json,
    timeoutMs,
  );
  return { topic: mqtt.topic, payload };
}
