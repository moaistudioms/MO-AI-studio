import { scrypt, randomBytes, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { readFile } from "node:fs/promises";
import { sql, one } from "./store.mjs";
const derive = promisify(scrypt);
export const ownerID = "owner:mo";
export async function hashPassword(
  password,
  salt = randomBytes(16).toString("hex"),
) {
  const key = await derive(password, salt, 64, {
    N: 32768,
    r: 8,
    p: 3,
    maxmem: 67108864,
  });
  return salt + ":" + key.toString("hex");
}
await sql(
  "create table if not exists owner_access (username text primary key, hash text, initial boolean)",
);
if (process.env.MO_PREVIEW === "1" && !process.env.MO_TEST) {
  const hash = await readFile(
    "/workspace/scratch/.mo-preview-owner",
    "utf8",
  ).catch(() => null);
  if (hash) await provision(hash);
}
export async function provision(hash) {
  await sql(
    "insert into owner_access values('mo.admin',$1,true) on conflict do nothing",
    hash,
  );
}
export async function authenticate({ username, password, next }) {
  if (
    username !== "mo.admin" ||
    typeof password !== "string" ||
    password.length > 128
  )
    return false;
  const row = await one(
    "select * from owner_access where username=$1",
    username,
  );
  if (
    !row ||
    !timingSafeEqual(
      Buffer.from(row.hash),
      Buffer.from(await hashPassword(password, row.hash.split(":")[0])),
    )
  )
    return false;
  if (row.initial) {
    if (
      typeof next !== "string" ||
      next.trim().length < 14 ||
      next.length > 128 ||
      password === next
    )
      return "setup";
    if (
      !(await one(
        "update owner_access set hash=$1,initial=false where username=$2 and initial and hash=$3 returning username",
        await hashPassword(next),
        username,
        row.hash,
      ))
    )
      return false;
  }
  return true;
}
