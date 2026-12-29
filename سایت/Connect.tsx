import { tr } from "./locale";
import { useState, useEffect, useRef } from "react";

async function call(path: string, body?: unknown) {
  if (import.meta.env.VITE_PAGES === "true" || location.protocol === "file:")
    return { ai: false, sms: false, logged: false };
  const r = await fetch(
    "/api/" + path,
    body
      ? {
          method: "POST",
          headers: { "Content-Type": "application/json", "X-Mo": "1" },
          body: JSON.stringify(body),
        }
      : {},
  );
  if (!r.ok)
    throw Error(
      r.status === 429
        ? "تعداد درخواست‌ها زیاد است. کمی بعد تلاش کنید."
        : r.status === 401
          ? "کد اشتباه یا منقضی است."
          : r.status === 503
            ? "سرویس هنوز فعال نشده است."
            : "ارتباط با سرویس برقرار نشد.",
    );
  return r.json();
}
function useConnection() {
  const [status, set] = useState<{
    requireLogin: boolean;
    image: boolean;
    ai: boolean;
    sms: boolean;
    logged: boolean;
  }>();
  const [failed, fail] = useState(false);
  useEffect(() => {
    call("status")
      .then(set)
      .catch(() => fail(true));
  }, []);
  return { status, failed };
}
const roles = {
  chat: "گفت‌وگوی عمومی",
  director: "کارگردان",
  writer: "نویسنده",
  designer: "طراح",
  analyst: "تحلیلگر پیج",
  teacher: "مدرس",
  marketing: "بازاریاب",
  prompt: "پرامپت‌نویس",
  planner: "برنامه‌ریز",
  editor: "تدوینگر",
};
const blank = { name: "", product: "", audience: "", tone: "", goal: "" };
const labels = {
  name: "نام برند",
  product: "محصول یا خدمت",
  audience: "مخاطبان",
  tone: "لحن برند",
  goal: "هدف",
};
export function Chat() {
  const [role, select] = useState("chat");
  const [brand, profile] = useState(blank);
  const [brands, list] = useState<(typeof blank)[]>([]);
  const [include, toggle] = useState(false);
  const [notice, tell] = useState("");
  const [open, expand] = useState(false);
  async function manage(action: string) {
    try {
      const result = await call(action, brand);
      list(result.brands || []);
      if (action === "deleteBrand") {
        profile(blank);
        toggle(false);
      }
      tell(action === "brands" ? "" : "ثبت شد");
    } catch {
      tell("ورود به حساب و تکمیل مشخصات برند لازم است.");
    }
  }

  const { status, failed } = useConnection();
  useEffect(() => {
    if (status?.logged) manage("brands");
  }, [status?.logged]);
  const [messages, update] = useState<string[]>(() =>
    JSON.parse(sessionStorage.getItem("resume") || "[]"),
  );
  useEffect(() => {
    sessionStorage.removeItem("resume");
  }, []);
  const [file, attach] = useState<File>(),
    [picture, show] = useState(""),
    [image, mode] = useState(false);
  const [partial, write] = useState("");
  function dictate() {
    const Speech =
      (window as any).SpeechRecognition ||
      (window as any).webkitSpeechRecognition;
    if (!Speech) return report("گفتار در این مرورگر پشتیبانی نمی‌شود.");
    const mic = new Speech();
    mic.lang = "fa-IR";
    mic.onresult = (e: any) => edit(e.results[0][0].transcript.slice(0, 2000));
    mic.onerror = () => report("دسترسی به میکروفون یا تشخیص گفتار ممکن نیست.");
    mic.start();
  }
  function speak() {
    if (!window.speechSynthesis) return report("خواندن متن پشتیبانی نمی‌شود.");
    const voice = new SpeechSynthesisUtterance(messages.at(-1));
    voice.lang = "fa-IR";
    speechSynthesis.cancel();
    speechSynthesis.speak(voice);
  }
  const [text, edit] = useState("");
  const [busy, wait] = useState(false);
  const [error, report] = useState("");
  const log = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (log.current) log.current.scrollTop = log.current.scrollHeight;
  }, [messages, busy, partial]);
  async function send() {
    if (!text.trim() || busy || !status?.ai) return;
    if (include && !brand.name.trim()) return report("نام برند را بنویسید.");
    if (status.requireLogin && !status.logged)
      return report("برای ارسال پیام ابتدا وارد حساب شوید.");
    const next = [...messages, text.trim()];
    update(next);
    wait(true);
    report("");
    edit("");
    try {
      const payload: any = {
        messages: next.slice(-9),
        image,
        stream: !image,
        assistant: role,
        brand: include ? brand : undefined,
      };
      if (file) {
        if (file.size > 2000000)
          throw Error("حجم فایل باید کمتر از دو مگابایت باشد.");
        const url = await new Promise<string>((ok, no) => {
          const reader = new FileReader();
          reader.onload = () => ok(String(reader.result));
          reader.onerror = no;
          reader.readAsDataURL(file);
        });
        payload.file = { mimeType: file.type, data: url.split(",")[1] };
      }
      if (image) {
        const r = await call("chat", payload);
        show(r.picture);
        update([...next, r.answer]);
      } else {
        const res = await fetch("/api/chat", {
          method: "POST",
          headers: { "Content-Type": "application/json", "X-Mo": "1" },
          body: JSON.stringify(payload),
        });
        if (!res.ok || !res.body)
          throw Error(
            res.status === 429
              ? "اعتبار یا سقف درخواست تمام شده است."
              : "خطای دریافت پاسخ",
          );
        const reader = res.body
          .pipeThrough(new TextDecoderStream())
          .getReader();
        let buffer = "",
          answer = "",
          done = false;
        while (true) {
          const chunk = await reader.read();
          if (chunk.done) break;
          const lines = (buffer + chunk.value).split("\n");
          buffer = lines.pop()!;
          for (const line of lines) {
            const event = JSON.parse(line);
            if (event.delta) {
              answer += event.delta;
              write(answer);
            }
            if (event.done) done = true;
          }
        }
        if (!done) throw Error("پاسخ ناقص بود. دوباره تلاش کنید.");
        update([...next, answer]);
      }
      attach(undefined);
    } catch (e) {
      update(messages);
      edit(text);
      report((e as Error).message);
    } finally {
      wait(false);
      write("");
    }
  }
  return (
    <>
      <section className="brand-kit">
        <div className="studio-row">
          <select
            aria-label="انتخاب دستیار"
            value={role}
            onChange={(e) => select(e.target.value)}
          >
            {Object.entries(roles).map(([id, label]) => (
              <option key={id} value={id}>
                {label}
              </option>
            ))}
          </select>
          <button aria-expanded={open} onClick={() => expand(!open)}>
            شناسنامهٔ برند {include && brand.name ? "· " + brand.name : ""}
          </button>
          <button
            disabled={busy}
            onClick={() => {
              select("planner");
              edit(
                "برای ۳۰ روز آینده یک تقویم محتوایی فارسی بنویس. برای هر روز ایده، قالب، شروع جذاب و دعوت به اقدام را کوتاه بنویس. سپس برای اولین روز یک سناریو، کپشن، پرامپت تصویر و پیشنهاد فیلم‌برداری بده.",
              );
              expand(true);
            }}
          >
            کارخانهٔ محتوا
          </button>
        </div>
        {open && (
          <div className="kit-fields">
            <p>
              مشخصات را وارد کن. با انتخاب گزینهٔ ارسال، اطلاعات برند همراه پیام
              بعدی به Gemini فرستاده می‌شود.
            </p>
            <div className="studio-row">
              <button
                onClick={() => {
                  profile(blank);
                  toggle(false);
                  tell("");
                }}
              >
                برند جدید
              </button>
              {brands.map((b) => (
                <button
                  key={b.name}
                  onClick={() => {
                    profile(b);
                    tell("");
                  }}
                >
                  {b.name}
                </button>
              ))}
            </div>
            {Object.entries(labels).map(([k, v]) => (
              <label key={k}>
                {v}
                <input
                  value={brand[k as keyof typeof blank]}
                  maxLength={k === "name" ? 60 : 100}
                  onChange={(e) => profile({ ...brand, [k]: e.target.value })}
                />
              </label>
            ))}
            <label>
              <input
                type="checkbox"
                checked={include}
                onChange={(e) => toggle(e.target.checked)}
              />{" "}
              ارسال اطلاعات برند با پیام‌ها
            </label>
            {status?.logged ? (
              <div className="studio-row">
                <button onClick={() => manage("saveBrand")}>
                  ذخیره یا به‌روزرسانی
                </button>
                <button
                  onClick={() =>
                    confirm("برند حذف شود؟") && manage("deleteBrand")
                  }
                >
                  حذف برند
                </button>
              </div>
            ) : (
              <p>برای ذخیره روی حساب وارد شوید.</p>
            )}
            <small>{notice}</small>
          </div>
        )}
      </section>
      <section className="panel mo-chat">
        <div role="log" ref={log}>
          {!messages.length && (
            <>
              <h2>{tr("امروز چه محتوایی بسازیم؟")}</h2>
              <p>
                {failed
                  ? "سرور در دسترس نیست."
                  : !status
                    ? "بررسی اتصال…"
                    : status.ai
                      ? "پیام‌ها برای پاسخ به Gemini ارسال می‌شوند. اطلاعات خصوصی ننویسید."
                      : "اتصال به Gemini هنوز فعال نشده است. می‌توانید پیش‌نویس بنویسید."}
              </p>
              {[
                "برای اولین ویدئوی آموزشی‌ام یک سناریو بنویس",
                "سه ایده برای معرفی محصولم بده",
                "برای یک هفته تقویم محتوا بساز",
              ].map((q) => (
                <button key={q} onClick={() => edit(q)}>
                  {q}
                </button>
              ))}
            </>
          )}
          {messages.map((m, i) => (
            <article key={i} dir="auto">
              <b>{i % 2 ? "دستیار" : "شما"}</b>
              {m}
            </article>
          ))}
          {busy && <p>{partial || "در حال پاسخ…"}</p>}
          {picture && <img src={picture} alt="تصویر تولیدشده" />}
        </div>
        <div className="chat-tools">
          {status?.requireLogin && !status.logged && (
            <button onClick={() => (location.hash = "auth")}>ورود</button>
          )}
          <button
            disabled={busy}
            onClick={() => {
              update([]);
              edit("");
              show("");
              attach(undefined);
              report("");
            }}
          >
            {tr("گفت\u200cوگوی جدید")}
          </button>
          <label>
            {file ? "حذف پیوست" : "عکس یا PDF"}
            <input
              type="file"
              hidden
              accept="image/png,image/jpeg,image/webp,application/pdf"
              onClick={(e) => {
                if (file) {
                  e.preventDefault();
                  attach(undefined);
                }
              }}
              onChange={(e) => {
                attach(e.target.files?.[0]);
                e.target.value = "";
              }}
            />
          </label>
          <button onClick={dictate}>{tr("گفتار")}</button>
          {!!messages.length && !busy && (
            <button onClick={speak}>{tr("خواندن پاسخ")}</button>
          )}
          {status?.image && (
            <button onClick={() => mode(!image)}>
              {image ? "بازگشت به متن" : "تولید تصویر"}
            </button>
          )}
        </div>
        {error && <small role="alert">{error}</small>}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            send();
          }}
        >
          <textarea
            aria-label="پیام"
            placeholder="پیامت را بنویس…"
            maxLength={2000}
            disabled={busy}
            value={text}
            onChange={(e) => edit(e.target.value)}
            onKeyDown={(e) => {
              if (
                e.key === "Enter" &&
                !e.shiftKey &&
                !e.nativeEvent.isComposing
              ) {
                e.preventDefault();
                send();
              }
            }}
          />
          <button disabled={!status?.ai || busy || !text.trim()}>
            {tr("ارسال")}
          </button>
        </form>
      </section>
    </>
  );
}
function digits(v: string) {
  return v
    .replace(/[۰-۹٠-٩]/g, (x) => String(x.charCodeAt(0) % 16))
    .replace(/\D/g, "");
}
export function Login({ dashboard }: { dashboard: (demo?: boolean) => void }) {
  const { status, failed } = useConnection();
  const [phone, set] = useState("");
  const [code, pin] = useState("");
  const [sent, step] = useState(false);
  const [busy, wait] = useState(false);
  const [err, report] = useState("");
  const [seconds, count] = useState(0);
  useEffect(() => {
    if (seconds) {
      const timer = setTimeout(() => count(seconds - 1), 1000);
      return () => clearTimeout(timer);
    }
  }, [seconds]);
  async function act(path: string) {
    if (busy) return;
    report("");
    wait(true);
    try {
      await call(path, { phone, code });
      if (path === "send") {
        step(true);
        count(60);
        pin("");
      }
      if (path === "verify") dashboard();
      if (path === "logout") location.reload();
    } catch (e) {
      report((e as Error).message);
    } finally {
      wait(false);
    }
  }
  return (
    <main className="page auth-page">
      <form
        className="auth-card mo-login"
        onSubmit={(e) => {
          e.preventDefault();
          if (status?.sms && !status.logged) act(sent ? "verify" : "send");
        }}
      >
        <h1>{status?.logged ? "شماره تأیید شد" : "ورود با شماره موبایل"}</h1>
        {status?.logged ? (
          <>
            <button type="button" onClick={() => dashboard()}>
              {tr("داشبورد من")}
            </button>
            <button type="button" disabled={busy} onClick={() => act("logout")}>
              {tr("خروج از حساب")}
            </button>
          </>
        ) : (
          <>
            <p>
              {failed
                ? "سرور در دسترس نیست."
                : !status
                  ? "بررسی اتصال…"
                  : !status.sms
                    ? "ارسال پیامک هنوز فعال نیست. برای بررسی سایت از نسخهٔ نمایشی استفاده کنید."
                    : sent
                      ? "کد ۶ رقمی تا دو دقیقه اعتبار دارد."
                      : "کد یک‌بارمصرف برای شما پیامک می‌شود."}
            </p>
            <label>
              {tr("شماره موبایل")}
              <input
                dir="ltr"
                type="tel"
                autoComplete="tel-national"
                required
                pattern="09[0-9]{9}"
                placeholder="09123456789"
                readOnly={sent || busy}
                value={phone}
                onChange={(e) => set(digits(e.target.value).slice(0, 11))}
              />
            </label>
            {sent && (
              <label>
                {tr("کد تأیید")}
                <input
                  dir="ltr"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  required
                  pattern="[0-9]{6}"
                  value={code}
                  onChange={(e) => pin(digits(e.target.value).slice(0, 6))}
                />
              </label>
            )}
            <button disabled={busy || !status?.sms}>
              {busy
                ? "لطفاً صبر کنید…"
                : sent
                  ? "تأیید و ورود"
                  : "دریافت کد پیامکی"}
            </button>
            {sent && (
              <>
                <button
                  type="button"
                  disabled={busy || !!seconds}
                  onClick={() => act("send")}
                >
                  ارسال دوباره {seconds || ""}
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    step(false);
                    pin("");
                  }}
                >
                  {tr("تغییر شماره")}
                </button>
              </>
            )}
            {!status?.sms && (
              <button type="button" onClick={() => dashboard(true)}>
                {tr("ورود نمایشی")}
              </button>
            )}
          </>
        )}
        <span role="alert">{err}</span>
      </form>
    </main>
  );
}
