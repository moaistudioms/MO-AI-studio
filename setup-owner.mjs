import { hashPassword, provision } from "./owner.mjs";
import { randomBytes } from "node:crypto";
import { writeFile } from "node:fs/promises";
import { one } from "./store.mjs";
const dest = process.argv[2];
if (!dest || (await one("select username from owner_access")))
  throw Error("Choose a private output file and an uninitialized database");
const code = randomBytes(20).toString("base64url");
const hash = await hashPassword(code);
await writeFile(
  dest,
  "MO AI Studio | #admin\nUsername: mo.admin\nOne-time code: " +
    code +
    "\nChoose your own password (14+ characters) on first sign-in.\n",
  { mode: 0o600, flag: "wx" },
);
if (process.argv.includes("--preview-only")) {
  if (!process.env.MO_TEST) throw Error("Use isolated preview provisioning");
  await writeFile("/workspace/scratch/.mo-preview-owner", hash, {
    mode: 0o600,
    flag: "wx",
  });
} else await provision(hash);
