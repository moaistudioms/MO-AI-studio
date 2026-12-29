import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { api } from "./api.mjs";
test("chat context, SMS confirmation, reuse prevention and logout", async (t) => {
  const http = global.fetch;
  const server = createServer(api);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => server.close());
  const url = "http://127.0.0.1:" + server.address().port + "/api/";
  const phone = "09120000000";
  let cookie = "",
    code;
  const post = (path, data = { phone }) =>
    http(url + path, {
      method: "POST",
      headers: { cookie, "X-Mo": "1", "Content-Type": "application/json" },
      body: JSON.stringify(data),
    });
  Object.assign(process.env, {
    GEMINI_API_KEY: "fixture",
    SMS_IR_KEY: "fixture",
    SMS_IR_TEMPLATE: "123",
  });
  t.mock.method(global, "fetch", async (endpoint, options) => {
    const payload = JSON.parse(options.body);
    if (endpoint.startsWith("https://api.sms.ir/")) {
      code = payload.parameters[0].value;
      return Response.json({ status: 1 });
    }
    if (endpoint.includes("zarinpal.com")) {
      return Response.json({
        data: endpoint.includes("/request.")
          ? { code: 100, authority: "sample" }
          : { code: 100, ref_id: 12345 },
      });
    }
    if (endpoint.includes("streamGenerateContent"))
      return new Response(
        "data: " +
          JSON.stringify({
            candidates: [{ content: { parts: [{ text: "تست" }] } }],
          }) +
          "\n\n",
      );
    assert.deepEqual(
      payload.contents.map((m) => m.role),
      ["user", "model", "user"],
    );
    return Response.json({
      candidates: [{ content: { parts: [{ text: "پاسخ" }] } }],
    });
  });
  assert.deepEqual(
    await (
      await post("chat", { messages: ["سلام", "سلام", "ایده بده"] })
    ).json(),
    { answer: "پاسخ" },
  );
  assert.equal((await post("admin")).status, 401);
  assert.equal((await post("send")).status, 200);
  assert.match(code, /^\d{6}$/);
  assert.equal((await post("send")).status, 429);
  assert.equal((await post("verify", { phone, code: "wrong" })).status, 401);
  const result = await post("verify", { phone, code });
  assert.equal(result.status, 200);
  cookie = result.headers.get("set-cookie").split(";")[0];
  const logged = async () =>
    (await (await http(url + "status", { headers: { cookie } })).json()).logged;
  assert.equal(await logged(), true);
  assert.equal((await post("verify", { phone, code })).status, 401);
  assert.equal((await post("admin")).status, 403);
  assert.equal(
    (await post("manage", { phone, blocked: false, credits: 999 })).status,
    403,
  );
  assert.equal(
    (await post("profile", { name: "مریم", avatar: "" })).status,
    200,
  );
  assert.equal((await post("ticket", { body: "تست" })).status, 200);
  assert.equal(
    (await post("progress", { lesson: "intro", seconds: 30 })).status,
    200,
  );
  assert.match(
    await (await post("chat", { stream: true, messages: ["متن"] })).text(),
    /تست/,
  );
  const deal = { id: "silver", price: 198000, sale: 10, units: 100, gift: 15 };
  assert.equal((await post("price", deal)).status, 403);
  const brand = {
    name: "تست",
    goal: "فروش",
    tone: "آرام",
    product: "چای",
    audience: "خانواده",
  };
  assert.deepEqual((await (await post("saveBrand", brand)).json()).brands, [
    brand,
  ]);
  assert.equal(
    (await (await post("deleteBrand", brand)).json()).brands.length,
    0,
  );
  process.env.MO_ADMIN_PHONE = phone;
  assert.equal((await post("price", deal)).status, 200);
  assert.equal((await post("price", { ...deal, sale: 105 })).status, 400);
  assert.equal(
    (await post("discount", { code: "extra", percent: 10 })).status,
    200,
  );
  assert.equal((await post("admin")).status, 200);
  assert.equal(
    (await post("lesson", { plan: "silver", title: "یک", body: "درس" })).status,
    200,
  );
  const { lessons } = await (await post("catalog")).json();
  const id = lessons[0].id;
  delete process.env.MO_ADMIN_PHONE;
  assert.equal((await post("read", { id })).status, 403);
  Object.assign(process.env, {
    PUBLIC_ORIGIN: "https://example.com",
    ZARINPAL_MERCHANT: "test",
    CREDITS_SILVER: "20",
  });
  assert.equal(
    (await post("checkout", { plan: "silver", coupon: "invalid" })).status,
    400,
  );
  assert.equal((await post("checkout", { plan: "silver" })).status, 200);
  assert.equal(
    (await post("checkout", { plan: "silver", coupon: "extra" })).status,
    400,
  );
  const callback = (status) =>
    http(url + "return?Authority=sample&Status=" + status, {
      redirect: "manual",
    });
  assert.equal((await callback("NOK")).status, 303);
  assert.equal((await post("read", { id })).status, 403);
  for (let i = 0; i < 2; i++) assert.equal((await callback("OK")).status, 303);
  assert.equal((await post("read", { id })).status, 200);
  const me = await (await post("me")).json();
  assert.equal(me.user.credits, 9);
  assert.equal(me.allowances.length, 1);
  assert.equal(me.allowances[0].balance, 100);
  assert.equal(me.user.name, "مریم");
  assert.equal(me.orders[0].ref, "12345");
  assert.equal(Number(me.orders[0].amount), 1782000);
  assert.equal(me.progress[0].seconds, 30);
  assert.equal(me.entries.length, 2);
  await post("logout");
  assert.equal(await logged(), false);
});

test("owner provisioning, permanent courses and independent subscription periods", async () => {
  const { provision, authenticate, hashPassword } = await import("./owner.mjs");
  const { settle, spend, balances, prices } = await import("./pricing.mjs");
  const { one, sql } = await import("./store.mjs");
  const { randomUUID } = await import("node:crypto");
  const username = "mo.admin",
    password = randomUUID(),
    next = randomUUID();
  await provision(await hashPassword(password));
  assert.equal(await authenticate({ username, password }), "setup");
  assert.equal(await authenticate({ username, password, next }), true);
  assert.equal(await authenticate({ username, password, next }), false);
  assert.equal(await authenticate({ username, password: next }), true);
  const owner = "billing-test";
  await sql("insert into members(phone,plan) values($1,'gold')", owner);
  for (const plan of ["pro-3", "credit-500"]) {
    const details = (await prices()).find((p) => p.id === plan);
    const id = randomUUID();
    await sql(
      "insert into orders(id,owner,plan) values($1,$2,$3)",
      id,
      owner,
      plan,
    );
    await settle({ id, details }, id);
    await settle({ id, details }, id);
  }
  assert.equal((await balances(owner)).length, 3);
  const refund = await spend(owner);
  assert.equal((await balances(owner))[0].balance, 2999);
  await refund();
  assert.equal((await balances(owner))[0].balance, 3000);
  assert.deepEqual(
    await one("select plan,credits from members where phone=$1", owner),
    { plan: "gold", credits: 510 },
  );
});
