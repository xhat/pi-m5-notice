import net from "node:net";
import { randomBytes } from "node:crypto";

function encodeRemainingLength(value) {
  const out = [];
  let n = value;
  do {
    let byte = n % 128;
    n = Math.floor(n / 128);
    if (n > 0) byte |= 0x80;
    out.push(byte);
  } while (n > 0);
  return Buffer.from(out);
}

function mqttString(value) {
  const data = Buffer.from(String(value), "utf8");
  if (data.length > 65535) throw new Error("MQTT string too long");
  const head = Buffer.allocUnsafe(2);
  head.writeUInt16BE(data.length, 0);
  return Buffer.concat([head, data]);
}

function packet(type, body) {
  return Buffer.concat([
    Buffer.from([type]),
    encodeRemainingLength(body.length),
    body,
  ]);
}

function clientId(prefix) {
  const suffix = `${process.pid.toString(36)}-${randomBytes(3).toString("hex")}`;
  return `${prefix || "pi-m5-notice"}-${suffix}`.slice(0, 23);
}

/**
 * Minimal MQTT 3.1.1 publisher: CONNECT -> CONNACK -> PUBLISH QoS0 -> DISCONNECT.
 * No TLS, no keepalive, no subscriptions. Enough for the M5 notice broker.
 */
export async function publishMqtt(config, payload, timeoutMs = 2500) {
  const host = String(config.host || "").trim();
  const port = Number(config.port) || 1883;
  const topic = String(config.topic || "m5/notice").trim();
  if (!host) throw new Error("MQTT host is empty");
  if (!topic) throw new Error("MQTT topic is empty");
  if (topic.length > 600) throw new Error("MQTT topic is too long");

  const data = Buffer.isBuffer(payload) ? payload : Buffer.from(String(payload), "utf8");
  if (data.length > 1900) {
    throw new Error(`payload too large for the device (${data.length} > 1900 bytes)`);
  }

  const username = String(config.username || "");
  const password = String(config.password || "");
  const cid = clientId(config.clientIdPrefix);

  let flags = 0x02; // clean session
  if (username) flags |= 0x80;
  if (password) flags |= 0x40;

  const connectBody = Buffer.concat([
    mqttString("MQTT"),
    Buffer.from([4, flags]),
    (() => {
      const b = Buffer.allocUnsafe(2);
      b.writeUInt16BE(15, 0);
      return b;
    })(),
    mqttString(cid),
    username ? mqttString(username) : Buffer.alloc(0),
    password ? mqttString(password) : Buffer.alloc(0),
  ]);

  const publishBody = Buffer.concat([
    mqttString(topic),
    data,
  ]);

  return await new Promise((resolve, reject) => {
    let settled = false;
    let received = Buffer.alloc(0);
    let published = false;

    const socket = net.createConnection({ host, port });
    socket.setNoDelay(true);

    const finish = (error) => {
      if (settled) return;
      settled = true;
      socket.destroy();
      if (error) reject(error);
      else resolve();
    };

    socket.setTimeout(timeoutMs, () => finish(new Error(`MQTT timeout after ${timeoutMs}ms`)));
    socket.on("error", (error) => finish(error));
    socket.on("close", () => {
      if (!settled) finish(new Error("MQTT socket closed before publish completed"));
    });

    socket.on("connect", () => {
      socket.write(packet(0x10, connectBody));
    });

    socket.on("data", (chunk) => {
      if (published) return;
      received = Buffer.concat([received, chunk]);
      if (received.length < 2) return;

      const type = received[0];
      if (type !== 0x20) {
        finish(new Error(`unexpected MQTT packet 0x${type.toString(16)}`));
        return;
      }
      if (received.length < 4) return;

      const returnCode = received[3];
      if (returnCode !== 0) {
        finish(new Error(`MQTT CONNACK refused (code ${returnCode})`));
        return;
      }

      published = true;
      // Callback runs after the bytes are flushed to the OS. Awaiting this is
      // important in `pi -p` mode, where the process exits at settle.
      socket.end(Buffer.concat([
        packet(0x30, publishBody), // PUBLISH QoS0, retain=false
        Buffer.from([0xe0, 0x00]), // DISCONNECT
      ]), () => finish());
    });
  });
}
