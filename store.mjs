import { PGlite } from "@electric-sql/pglite";
import pg from "pg";
import { createClient } from "redis";
import { randomUUID, createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
const env = process.env.MO_TEST ? { MO_TEST: "1" } : process.env;
const db = env.DATABASE_URL
  ? new pg.Pool({ connectionString: env.DATABASE_URL })
  : new PGlite(
      env.MO_TEST
        ? "memory://"
        : fileURLToPath(
            new URL(
              env.MO_PREVIEW ? "./.mo-preview" : "./.mo-data",
              import.meta.url,
            ),
          ),
    );
export const sql = async (q, ...params) => (await db.query(q, params)).rows;
export const one = async (...args) => (await sql(...args))[0];
export const digest = (v) => createHash("sha256").update(v).digest("hex");
export const redis = env.REDIS_URL
  ? createClient({ url: env.REDIS_URL })
  : null;
if (redis) {
  redis.on("error", () => console.error("Redis offline"));
  await redis.connect();
}
for (const q of [
  "create table if not exists members(phone text primary key,name text default '',avatar text default '',blocked boolean default false,credits int default 10,plan text default '',expires timestamptz)",
  "create table if not exists logins(id text primary key,phone text references members,expires timestamptz)",
  "create table if not exists entries(id text primary key,kind text,owner text,body text,reply text default '',created timestamptz default now())",
  "create table if not exists orders(id text primary key,owner text,plan text,amount int,authority text unique,ref text unique,created timestamptz default now())",
  "create table if not exists catalog(id text primary key,price int)",
  "insert into catalog values ('bronze',5000000),('silver',10000000),('gold',15000000) on conflict do nothing",
  "create table if not exists coupons(code text primary key,percent int)",
  "create table if not exists stats(day date primary key,visits int default 0,errors int default 0)",
  "create table if not exists progress(owner text,lesson text,seconds int,primary key(owner,lesson))",
])
  await sql(q);
export async function login(id, phone) {
  await sql(
    "insert into members(phone) values($1) on conflict do nothing",
    phone,
  );
  await sql("delete from logins where expires<=now()");
  if (redis) return redis.set("mo:session:" + digest(id), phone, { EX: 86400 });
  await sql(
    "insert into logins values($1,$2,now()+interval '1 day')",
    digest(id),
    phone,
  );
}
export async function logout(id) {
  if (!id) return;
  if (redis) return redis.del("mo:session:" + digest(id));
  await sql("delete from logins where id=$1", digest(id));
}
export async function member(id) {
  if (!id) return null;
  const phone = redis
    ? await redis.get("mo:session:" + digest(id))
    : (
        await one(
          "select phone from logins where id=$1 and expires>now()",
          digest(id),
        )
      )?.phone;
  if (!phone) return null;
  const m = await one(
    "select * from members where phone=$1 and not blocked",
    phone,
  );
  return m ? { ...m, admin: phone === process.env.MO_ADMIN_PHONE } : null;
}
export async function entry(kind, owner, body) {
  await sql(
    "insert into entries(id,kind,owner,body) values($1,$2,$3,$4)",
    randomUUID(),
    kind,
    owner,
    body,
  );
}
