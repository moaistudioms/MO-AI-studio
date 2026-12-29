import { sql, one } from "./store.mjs";
import { z } from "zod";
const assistants = {
  chat: "دستیار عمومی",
  director: "کارگردان؛ سناریوی زمان‌بندی‌شده، پلان و حرکت دوربین پیشنهاد بده.",
  writer: "نویسنده؛ سه شروع، یک کپشن و دعوت به اقدام بنویس.",
  designer: "طراح؛ ترکیب‌بندی، پالت و پرامپت تصویر پیشنهاد بده.",
  analyst: "تحلیلگر؛ فقط داده‌های ارائه‌شده را تحلیل کن و عدد نساز.",
  teacher: "مدرس؛ با یک مثال عملی توضیح بده و تمرین بده.",
  marketing: "بازاریاب؛ مخاطب، پیشنهاد و معیار سنجش کمپین را مشخص کن.",
  prompt: "متخصص پرامپت؛ متن آماده کپی برای مدل مقصد بساز.",
  planner: "برنامه‌ریز؛ خروجی را به تقویم با روز، قالب و موضوع تبدیل کن.",
  editor: "تدوینگر؛ ترتیب برش‌ها، ریتم، متن روی تصویر و صدا را پیشنهاد بده.",
};
const brand = z.object({
  name: z.string().trim().min(1).max(60),
  audience: z.string().max(160),
  tone: z.string().max(100),
  product: z.string().max(240),
  goal: z.string().max(160),
});
await sql(
  "create table if not exists brands(owner text,name text,profile jsonb,primary key(owner,name))",
);
export async function studio(action, owner, data, send) {
  if (action === "saveBrand") {
    const parsed = brand.safeParse(data);
    if (!parsed.success) return send(400);
    const b = parsed.data;
    await sql(
      "insert into brands values($1,$2,$3) on conflict(owner,name) do update set profile=excluded.profile",
      owner,
      b.name,
      JSON.stringify(b),
    );
  }
  if (action === "deleteBrand")
    await sql(
      "delete from brands where owner=$1 and name=$2",
      owner,
      data.name,
    );
  return send(200, {
    brands: (
      await sql(
        "select profile from brands where owner=$1 order by name",
        owner,
      )
    ).map((r) => r.profile),
  });
}
export function instruction(id) {
  return typeof id === "string" && Object.hasOwn(assistants, id)
    ? assistants[id]
    : assistants.chat;
}
export function brandContext(info) {
  const result = brand.safeParse(info);
  return result.success
    ? "اطلاعات برند برای این درخواست: " + JSON.stringify(result.data) + "\n"
    : "";
}
