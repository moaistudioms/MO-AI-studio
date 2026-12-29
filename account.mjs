import { studio } from "./studio.mjs";
import { prices, balances } from "./pricing.mjs";
import { one, sql, entry } from "./store.mjs";
import { order, enabled } from "./commerce.mjs";
import { z } from "zod";
const text = z.string().trim().min(1).max(3000);
const int = z.number().int().nonnegative();
const rules = {
  profile: z.object({
    name: text.max(60),
    avatar: z.union([z.literal(""), z.url({ protocol: /^https$/ }).max(500)]),
  }),
  ticket: z.object({ body: text }),
  progress: z.object({ lesson: text.max(100), seconds: int.max(86400) }),
  checkout: z.object({
    plan: text.max(32),
    coupon: z.string().max(40).optional(),
  }),
  lesson: z.object({
    title: text.max(120),
    plan: z.enum(["bronze", "silver", "gold"]),
    body: text,
  }),
  publish: z.object({
    kind: z.enum(["course", "article", "notice", "banner"]),
    body: text,
  }),
  remove: z.object({ id: z.uuid() }),
  reply: z.object({ id: z.uuid(), body: text }),
  price: z.object({
    id: text.max(32),
    sale: int.max(90),
    units: int.max(1000000),
    gift: int.max(365),
    price: int.min(1000).max(200000000),
  }),
  discount: z.object({ code: text.max(40), percent: int.max(90) }),
  manage: z.object({
    phone: z.string().regex(/^09\d{9}$/),
    blocked: z.boolean(),
    credits: int.max(100000),
  }),
};
export async function account(path, user, data, send) {
  const action = path.slice(5);
  if (action === "catalog")
    return send(200, {
      prices: await prices(),
      posts: await sql(
        "select id,kind,body from entries where kind in ('banner','article','course','notice') order by created desc limit 100",
      ),
      lessons: await sql(
        "select id,reply as title,owner as plan from entries where kind='lesson' order by created desc",
      ),
      payment: enabled(),
    });
  if (["visit", "error"].includes(action)) {
    const key = action === "visit" ? "visits" : "errors";
    await sql(
      "insert into stats(day," +
        key +
        ") values(current_date,1) on conflict(day) do update set " +
        key +
        "=stats." +
        key +
        "+1",
    );
    return send(200);
  }
  if (!user) return send(401);
  const owner = user.phone;
  if (["brands", "saveBrand", "deleteBrand"].includes(action))
    return studio(action, owner, data, send);
  if (action === "read") {
    const lesson = await one(
      "select id,owner,body,reply from entries where kind='lesson' and id=$1",
      data.id,
    );
    const ranks = ["bronze", "silver", "gold"];
    if (!lesson) return send(404);
    if (
      !user.admin &&
      (ranks.indexOf(user.plan) < ranks.indexOf(lesson.owner) ||
        (user.expires && new Date(user.expires) <= new Date()))
    )
      return send(403);
    return send(200, lesson);
  }
  if (action === "me")
    return send(200, {
      user,
      allowances: await balances(owner),
      orders: await sql(
        "select id,amount,plan,ref,created from orders where owner=$1 order by created desc",
        owner,
      ),
      entries: await sql(
        "select * from entries where owner=$1 and kind in ('chat','ticket') order by created desc limit 50",
        owner,
      ),
      progress: await sql("select * from progress where owner=$1", owner),
    });
  if (action === "admin") {
    if (!user.admin) return send(403);
    return send(200, {
      users: await sql("select * from members"),
      tickets: await sql(
        "select * from entries where kind='ticket' order by created desc",
      ),
      orders: await sql(
        "select id,owner,amount,plan,ref,created from orders order by created desc",
      ),
      stats: await sql("select * from stats order by day desc limit 30"),
      coupons: await sql("select * from coupons"),
    });
  }
  const parsed = Object.hasOwn(rules, action) && rules[action].safeParse(data);
  if (!parsed?.success) return send(400);
  const d = parsed.data;
  if (action === "profile")
    await sql(
      "update members set name=$1,avatar=$2 where phone=$3",
      d.name,
      d.avatar,
      owner,
    );
  else if (action === "ticket") await entry("ticket", owner, d.body);
  else if (action === "progress")
    await sql(
      "insert into progress values($1,$2,$3) on conflict(owner,lesson) do update set seconds=excluded.seconds",
      owner,
      d.lesson,
      d.seconds,
    );
  else if (action === "checkout") return order(user, d, send);
  else if (action === "remove")
    await sql(
      "delete from entries where id=$1 and ((owner=$2 and kind='chat') or ($3 and kind in ('article','course','banner','notice','lesson')))",
      d.id,
      owner,
      user.admin,
    );
  else {
    if (!user.admin) return send(403);
    if (action === "lesson")
      await sql(
        "insert into entries(id,kind,owner,reply,body) values($1,'lesson',$2,$3,$4)",
        crypto.randomUUID(),
        d.plan,
        d.title,
        d.body,
      );
    if (action === "publish") await entry(d.kind, owner, d.body);
    if (action === "price")
      if (
        !(await one(
          "update catalog set price=$1,sale=$2,units=$3,gift=case when kind='course' then $4 else 0 end where id=$5 and kind!='migration' and (kind='course' or $3>0) returning id",
          d.price,
          d.sale,
          d.units,
          d.gift,
          d.id,
        ))
      )
        return send(400);
    if (action === "discount")
      await sql(
        "insert into coupons values($1,$2) on conflict(code) do update set percent=$2",
        d.code,
        d.percent,
      );
    if (action === "reply")
      await sql(
        "update entries set reply=$1 where id=$2 and kind='ticket'",
        d.body,
        d.id,
      );
    if (action === "manage" && d.phone !== owner)
      await sql(
        "update members set blocked=$1,credits=$2 where phone=$3",
        d.blocked,
        d.credits,
        d.phone,
      );
  }
  send(200);
}
