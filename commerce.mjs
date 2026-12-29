import { settle } from "./pricing.mjs";
import { sql, one } from "./store.mjs";
import { randomUUID } from "node:crypto";
const env = process.env;
export const enabled = () =>
  Boolean(
    env.ZARINPAL_MERCHANT && /^https:\/\/[^/]+$/.test(env.PUBLIC_ORIGIN || ""),
  );
async function gateway(method, params) {
  const r = await fetch(
    "https://payment.zarinpal.com/pg/v4/payment/" + method + ".json",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: AbortSignal.timeout(12000),
      body: JSON.stringify({ merchant_id: env.ZARINPAL_MERCHANT, ...params }),
    },
  );
  if (!r.ok) throw Error("gateway");
  return (await r.json()).data;
}
export async function order(user, data, send) {
  if (!enabled()) return send(503);
  const item = await one("select * from catalog where id=$1", data.plan);
  if (!item || item.kind === "migration" || (item.sale && data.coupon))
    return send(400);
  const discount = data.coupon
    ? await one("select percent from coupons where code=$1", data.coupon)
    : null;
  if (data.coupon && !discount) return send(400);
  const amount =
    Math.round(
      (item.price * (100 - (discount?.percent || item.sale || 0))) / 100,
    ) * 10;
  const id = randomUUID();
  const pay = await gateway("request", {
    amount,
    currency: "IRR",
    description: "MO AI Studio " + item.id,
    callback_url: env.PUBLIC_ORIGIN + "/api/return",
  });
  if (pay?.code !== 100 || !pay.authority) return send(502);
  await sql(
    "insert into orders(id,owner,plan,amount,authority,details) values($1,$2,$3,$4,$5,$6)",
    id,
    user.phone,
    item.id,
    amount,
    pay.authority,
    JSON.stringify(item),
  );
  send(200, {
    url:
      "https://payment.zarinpal.com/pg/StartPay/" +
      encodeURIComponent(pay.authority),
    amount,
  });
}
export async function verify(url, res) {
  const authority = url.searchParams.get("Authority");
  const row = await one("select * from orders where authority=$1", authority);
  let ok = !!row?.ref;
  if (enabled() && row && !ok && url.searchParams.get("Status") === "OK") {
    const result = await gateway("verify", {
      amount: Number(row.amount),
      authority,
    });
    if ([100, 101].includes(result?.code) && result.ref_id) {
      await settle(row, String(result.ref_id));
      ok = true;
    }
  }
  res.writeHead(303, { Location: ok ? "/#dashboard" : "/#cart" });
  res.end();
}
