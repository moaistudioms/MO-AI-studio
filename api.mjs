import { instruction, brandContext } from "./studio.mjs";
import { authenticate, ownerID } from "./owner.mjs";
import { spend } from "./pricing.mjs";
import { randomInt, randomBytes } from "node:crypto";
import { redis, member, login, logout, entry, one, sql } from "./store.mjs";
import { account } from "./account.mjs";
import { verify } from "./commerce.mjs";
const pins = new Map(),
  limits = new Map();
const lifetime = 86400000;
async function throttle(key, max, ms) {
  if (redis) {
    const n = await redis.eval(
      "local n=redis.call('INCR',KEYS[1]) if n==1 then redis.call('PEXPIRE',KEYS[1],ARGV[1]) end return n",
      { keys: ["mo:limit:" + key], arguments: [String(ms)] },
    );
    return Number(n) > max;
  }
  let row = limits.get(key);
  if (!row || row.until <= Date.now())
    limits.set(key, (row = { until: Date.now() + ms, count: 0 }));
  return ++row.count > max;
}
setInterval(() => {
  for (const map of [pins, limits])
    for (const [key, val] of map) if (val.until <= Date.now()) map.delete(key);
}, 60000).unref();

export async function api(req, res) {
  const env = process.env,
    path = req.url;
  const sms = !!(env.SMS_IR_KEY && /^\d+$/.test(env.SMS_IR_TEMPLATE || ""));
  const ai = !!env.GEMINI_API_KEY;
  const sid = req.headers.cookie?.match(/(?:^|; *)__Host-mo=([a-f0-9]+)/)?.[1];
  const session = await member(sid);
  if (session?.phone === ownerID) session.admin = true;
  if (req.method === "GET" && path.startsWith("/api/return?"))
    return verify(new URL(path, "http://localhost"), res);
  function send(status, data = {}) {
    if (res.headersSent)
      return res.end(JSON.stringify({ done: status === 200 }) + "\n");
    res.writeHead(status, {
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
    });
    res.end(JSON.stringify(data));
  }
  const cookie = (id, age) =>
    res.setHeader(
      "Set-Cookie",
      "__Host-mo=" +
        id +
        "; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=" +
        age,
    );
  if (req.method === "GET" && path === "/api/status")
    return send(200, {
      ai,
      requireLogin: env.MO_REQUIRE_LOGIN === "1",
      sms,
      logged: !!session,
      admin: !!session?.admin,
      image: !!(session && env.GEMINI_IMAGE_MODEL),
    });
  if (
    req.method !== "POST" ||
    req.headers["content-type"] !== "application/json" ||
    req.headers["x-mo"] !== "1"
  )
    return send(403);
  const ip = req.socket.remoteAddress;
  if (await throttle(ip, 100, 60000)) return send(429);
  let data;
  try {
    const chunks = [];
    let size = 0;
    for await (const part of req) {
      if ((size += part.length) > (path === "/api/chat" ? 3000000 : 64000))
        return send(413);
      chunks.push(part);
    }
    data = JSON.parse(Buffer.concat(chunks).toString());
    if (!data || typeof data !== "object") return send(400);
  } catch {
    return send(400);
  }
  try {
    if (path === "/api/owner") {
      if (await throttle("owner:" + ip, 10, 600000)) return send(429);
      const result = await authenticate(data);
      if (result === "setup") return send(200, { setup: true });
      if (!result) return send(401);
      const id = randomBytes(32).toString("hex");
      await logout(sid);
      await login(id, ownerID);
      cookie(id, 7200);
      return send(200, { logged: true });
    }
    if (path === "/api/logout") {
      await logout(sid);
      cookie("", 0);
      return send(200);
    }
    if (path === "/api/chat") {
      if (!ai) return send(503);
      if (!session && env.MO_REQUIRE_LOGIN === "1") return send(401);
      const image = data.image === true,
        stream = data.stream === true && !image;
      if (image && (!session || !env.GEMINI_IMAGE_MODEL)) return send(403);
      const file = data.file;
      if (
        file &&
        (!["image/png", "image/jpeg", "image/webp", "application/pdf"].includes(
          file.mimeType,
        ) ||
          typeof file.data !== "string" ||
          !/^[A-Za-z0-9+/]+={0,2}$/.test(file.data))
      )
        return send(400);
      const materials = await sql(
        "select left(body,300) as summary from entries where kind='course' order by created desc limit 10",
      );
      const m = data.messages;
      if (
        !Array.isArray(m) ||
        !m.length ||
        m.length > 9 ||
        !(m.length % 2) ||
        m.some((s) => typeof s !== "string" || !s.trim() || s.length > 4000)
      )
        return send(400);
      if (
        (await throttle("chat" + ip, 12, 60000)) ||
        (await throttle("budget", 300, lifetime))
      )
        return send(429);
      const refund = session ? await spend(session.phone) : null;
      if (session && !refund) return send(429);
      let charged = false;
      try {
        const model = encodeURIComponent(
          image
            ? env.GEMINI_IMAGE_MODEL
            : env.GEMINI_MODEL || "gemini-2.5-flash",
        );
        const r = await fetch(
          "https://generativelanguage.googleapis.com/v1beta/models/" +
            model +
            (stream ? ":streamGenerateContent?alt=sse" : ":generateContent"),
          {
            method: "POST",
            headers: {
              "x-goog-api-key": env.GEMINI_API_KEY,
              "Content-Type": "application/json",
            },
            signal: AbortSignal.timeout(35000),
            body: JSON.stringify({
              systemInstruction: {
                parts: [
                  {
                    text:
                      instruction(data.assistant) +
                      "\n" +
                      "دستیار تولید محتوای MO AI Studio هستی. فارسی، کوتاه و کاربردی پاسخ بده. دوره‌ها: " +
                      materials.map((c) => c.summary).join(" / "),
                  },
                ],
              },
              contents: m.map((v, i) => {
                const text =
                  (i === m.length - 1 ? brandContext(data.brand) : "") + v;
                return {
                  role: i % 2 ? "model" : "user",
                  parts:
                    file && i === m.length - 1
                      ? [
                          { text },
                          {
                            inlineData: {
                              mimeType: file.mimeType,
                              data: file.data,
                            },
                          },
                        ]
                      : [{ text }],
                };
              }),
              generationConfig: image
                ? { responseModalities: ["TEXT", "IMAGE"] }
                : { maxOutputTokens: 1800 },
            }),
          },
        );
        if (!r.ok) return send(r.status === 429 ? 429 : 502);
        const parts = (result) => result.candidates?.[0]?.content?.parts || [];
        const extract = (result) =>
          parts(result)
            .filter((p) => !p.thought)
            .map((p) => p.text)
            .join("");
        let answer = "";
        if (stream) {
          res.writeHead(200, {
            "Content-Type": "application/x-ndjson",
            "Cache-Control": "no-store",
          });
          let pending = "";
          for await (const chunk of r.body.pipeThrough(
            new TextDecoderStream(),
          )) {
            const lines = (pending + chunk).split("\n");
            pending = lines.pop();
            for (const line of lines)
              if (line.startsWith("data:")) {
                const delta = extract(JSON.parse(line.slice(5))).slice(
                  0,
                  4000 - answer.length,
                );
                if (delta) {
                  answer += delta;
                  res.write(JSON.stringify({ delta }) + "\n");
                }
              }
          }
        } else {
          const result = await r.json();
          if (image) {
            const pic = parts(result).find((p) => p.inlineData)?.inlineData;
            if (
              !pic ||
              !["image/png", "image/jpeg", "image/webp"].includes(pic.mimeType)
            )
              return send(502);
            charged = true;
            return send(200, {
              picture: "data:" + pic.mimeType + ";base64," + pic.data,
              answer: extract(result) || "تصویر آماده است.",
            });
          }
          answer = extract(result).trim();
        }
        if (!answer) return send(502);
        const reply = answer.slice(0, 4000);
        if (session)
          await entry("chat", session.phone, JSON.stringify([...m, reply]));
        charged = true;
        return send(200, { answer: reply });
      } finally {
        if (refund && !charged) await refund();
      }
    }
    if (!["/api/send", "/api/verify"].includes(path))
      return await account(path, session, data, send);
    if (!sms) return send(503);
    const { phone, code } = data;
    if (typeof phone !== "string" || !/^09\d{9}$/.test(phone)) return send(400);
    if (path === "/api/send") {
      if (
        (await throttle("pause" + phone, 1, 60000)) ||
        (await throttle("number" + phone, 5, 3600000)) ||
        (await throttle("sms" + ip, 15, 3600000)) ||
        (await throttle("total", 100, lifetime))
      )
        return send(429);
      const pin = String(randomInt(100000, 1000000));
      const r = await fetch("https://api.sms.ir/v1/send/verify", {
        method: "POST",
        signal: AbortSignal.timeout(12000),
        headers: {
          "X-API-KEY": env.SMS_IR_KEY,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          mobile: phone,
          templateId: Number(env.SMS_IR_TEMPLATE),
          parameters: [{ name: env.SMS_IR_PARAM || "Code", value: pin }],
        }),
      });
      if (!r.ok || (await r.json()).status !== 1) return send(502);
      pins.set(phone, { pin, until: Date.now() + 120000, tries: 0 });
      return send(200);
    }
    if (path === "/api/verify") {
      const row = pins.get(phone);
      if (!row || row.until <= Date.now()) return send(401);
      if (++row.tries >= 5) pins.delete(phone);
      if (row.pin !== code) return send(401);
      pins.delete(phone);
      await logout(sid);
      const id = randomBytes(32).toString("hex");
      await login(id, phone);
      cookie(id, 86400);
      return send(200);
    }
    send(404);
  } catch {
    send(502);
  }
}
