import previewPrices from "./preview-prices.json";
const staticPreview = import.meta.env.VITE_PAGES === "true";
import { tr } from "./locale";
import { useEffect, useState } from "react";
export async function request(path: string, data: unknown = {}) {
  if (staticPreview) {
    if (path === "catalog") return { prices: previewPrices, posts: [], lessons: [], payment: false };
    throw Error("این بخش در پیش‌نمایش عمومی غیرفعال است.");
  }
  if (location.protocol === "file:") throw Error("نسخه آفلاین");
  const r = await fetch("/api/" + path, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Mo": "1" },
    body: JSON.stringify(data),
  });
  if (!r.ok)
    throw Error(
      r.status === 401
        ? "ابتدا وارد حساب شوید."
        : r.status === 403
          ? "دسترسی مجاز نیست."
          : r.status === 400
            ? "اطلاعات یا کد تخفیف معتبر نیست."
            : "سرویس در دسترس نیست.",
    );
  return r.json();
}
const names: Record<string, string> = {
  bronze: "برنزی",
  silver: "نقره‌ای",
  gold: "طلایی",
};
export const money = (n: number) => n.toLocaleString("fa-IR") + " تومان";
const titles: Record<string, string> = {
  support: "پشتیبانی",
  dashboard: "حساب من",
  admin: "مدیریت",
  checkout: "بررسی سفارش",
  privacy: "حریم خصوصی",
  terms: "شرایط استفاده",
  about: "دربارهٔ ما",
  contact: "تماس با ما",
};
const info: Record<string, string> = {
  privacy:
    "شماره موبایل برای ورود و پیامک استفاده می‌شود. پیام‌های متنی برای پاسخ به Gemini ارسال می‌شوند و برای اعضا در تاریخچه ذخیره می‌شوند. اطلاعات حساس ارسال نکنید. برای حذف مکالمه از داشبورد استفاده کنید.",
  terms:
    "محتوای نمایشی قابل خرید نیست. در صورت فعال‌سازی فروش، مبلغ نهایی پیش از انتقال به درگاه نمایش داده می‌شود. پاسخ دستیار ممکن است خطا داشته باشد و باید پیش از انتشار بررسی شود.",
  about:
    "در MO AI Studio از انتخاب ایده تا نوشتن سناریو، فیلم‌برداری و تدوین را با تمرین‌های کوتاه یاد می‌گیرید.",
  contact:
    "برای پیگیری درخواست‌ها وارد حساب شوید و از بخش پشتیبانی تیکت ثبت کنید.",
};
export function Portal({ page, go, plan, catalog }: any) {
  const [data, set] = useState<any>(null),
    [error, note] = useState(""),
    [busy, wait] = useState(false);
  const load = () =>
    request(page === "admin" ? "admin" : "me")
      .then(set)
      .catch((e) => note(e.message));
  useEffect(() => {
    if (!info[page]) load();
  }, [page]);
  async function run(action: string, values: any) {
    wait(true);
    note("");
    try {
      const result = await request(action, values);
      if (action === "checkout") {
        if (
          confirm(
            "مبلغ نهایی " +
              money(result.amount / 10) +
              " است. به زرین‌پال برویم؟",
          )
        )
          location.assign(result.url);
        return;
      }
      if (
        ["logout", "lesson", "price", "publish", "remove", "discount"].includes(
          action,
        )
      )
        return location.reload();
      await load();
      note("ثبت شد.");
    } catch (e) {
      note((e as Error).message);
    } finally {
      wait(false);
    }
  }
  function form(action: string, label: string, fields: any, extra: any = {}) {
    return (
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const d: any = Object.fromEntries(new FormData(e.currentTarget));
          for (const key of ["price", "percent", "credits"])
            if (key in d) d[key] = Number(d[key]);
          if (action === "manage") d.blocked = d.state === "off";
          run(action, { ...extra, ...d });
        }}
      >
        {fields}
        <button disabled={busy}>{tr(label)}</button>
      </form>
    );
  }
  const orders = data?.orders || [],
    user = data?.user;
  const receipts = (
    <section>
      <h2>{tr("سفارش\u200cها و رسیدها")}</h2>
      {!orders.length && "سفارشی ثبت نشده است."}
      {orders.map((o: any) => (
        <details key={o.id}>
          <summary>
            {title(o.plan)} · {money(o.amount / 10)} ·{" "}
            {o.ref ? "پرداخت شده" : "تأیید نشده"}
          </summary>
          {o.owner} · {new Date(o.created).toLocaleDateString("fa-IR")} ·{" "}
          {o.ref || o.id}{" "}
          {o.ref && <button onClick={() => window.print()}>چاپ رسید</button>}
        </details>
      ))}
    </section>
  );
  return (
    <main className="container hub">
      <h1>{tr(titles[page])}</h1>
      {error && (page !== "admin" || data) && <p role="status">{error}</p>}
      {info[page] ? (
        <section>
          {info[page]}
          <button onClick={() => go("support")}>{tr("پشتیبانی")}</button>
        </section>
      ) : !data && page === "admin" ? (
        staticPreview ? <section>مدیریت فقط در نسخهٔ متصل به سرور فعال است. در این صفحه اطلاعات ورود وارد نکنید.</section> : <OwnerLogin />
      ) : !data ? (
        <button onClick={() => go("auth")}>{tr("ورود به حساب")}</button>
      ) : page === "admin" ? (
        <>
          <Pricing edit prices={catalog.prices} />
          <section>
            <button onClick={() => run("logout", {})}>خروج از مدیریت</button>
            <h2>گزارش فعالیت</h2>درآمد تأییدشده{" "}
            {money(
              orders.reduce(
                (n: number, o: any) => n + (o.ref ? o.amount / 10 : 0),
                0,
              ),
            )}
            {data.stats.map((r: any) => (
              <p key={r.day}>
                {String(r.day).slice(0, 10)} · {r.visits} بازدید · {r.errors}{" "}
                خطا
              </p>
            ))}
          </section>
          <section>
            <h2>اعضا و اعتبار هوش مصنوعی</h2>
            {data.users
              .filter((u: any) => u.phone !== "owner:mo")
              .map((u: any) => (
                <details key={u.phone}>
                  <summary>
                    {u.phone} · {u.name} · {u.credits} اعتبار
                  </summary>
                  {form(
                    "manage",
                    "ذخیره",
                    <>
                      <input
                        type="number"
                        name="credits"
                        defaultValue={u.credits}
                        min="0"
                      />
                      <select
                        name="state"
                        defaultValue={u.blocked ? "off" : "on"}
                      >
                        <option value="off">مسدود</option>
                        <option value="on">فعال</option>
                      </select>
                    </>,
                    { phone: u.phone },
                  )}
                </details>
              ))}
          </section>
          {receipts}
          <section>
            <h2>قیمت و تخفیف</h2>
            {form(
              "discount",
              "ثبت کد",
              <>
                <input name="code" placeholder="کد تخفیف" required />
                <input
                  name="percent"
                  type="number"
                  placeholder="درصد"
                  min="0"
                  max="90"
                  required
                />
              </>,
            )}
            {data.coupons.map((c: any) => (
              <p key={c.code}>
                {c.code} · {c.percent}٪
              </p>
            ))}
          </section>
          <section>
            <h2>درس ویژهٔ اعضا</h2>
            {form(
              "lesson",
              "افزودن درس",
              <>
                <input name="title" placeholder="عنوان درس" required />
                <select name="plan">
                  {Object.entries(names).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </select>
                <textarea name="body" placeholder="متن درس" required />
              </>,
            )}
            {catalog.lessons?.map((p: any) => (
              <p key={p.id}>
                {p.title}
                <button
                  onClick={() =>
                    confirm("حذف شود؟") && run("remove", { id: p.id })
                  }
                >
                  {tr("حذف")}
                </button>
              </p>
            ))}
          </section>
          <section>
            <h2>انتشار محتوا</h2>
            {form(
              "publish",
              "انتشار",
              <>
                <select name="kind">
                  <option value="course">معرفی دوره</option>
                  <option value="article">مقاله</option>
                  <option value="banner">بنر</option>
                  <option value="notice">اعلان</option>
                </select>
                <textarea name="body" required placeholder="متن" />
              </>,
            )}
            {catalog.posts.map((p: any) => (
              <p key={p.id}>
                {p.body}
                <button
                  onClick={() =>
                    confirm("حذف شود؟") && run("remove", { id: p.id })
                  }
                >
                  {tr("حذف")}
                </button>
              </p>
            ))}
          </section>
          <section>
            <h2>{tr("تیکت\u200cها")}</h2>
            {data.tickets.map((t: any) => (
              <div key={t.id}>
                {t.owner} · {t.body}
                {form(
                  "reply",
                  "پاسخ",
                  <textarea name="body" defaultValue={t.reply} required />,
                  { id: t.id },
                )}
              </div>
            ))}
          </section>
        </>
      ) : page === "checkout" ? (
        <section>
          {!plan ? (
            <button onClick={() => go("packages")}>{tr("انتخاب بسته")}</button>
          ) : (
            <>
              <h2>{title(plan)}</h2>
              {money(
                catalog.prices.find((i: any) => i.id === plan)?.final || 0,
              )}
              {catalog.payment ? (
                form(
                  "checkout",
                  "بررسی مبلغ و پرداخت",
                  catalog.prices.find((i: any) => i.id === plan)?.sale ? (
                    <small>
                      تخفیف محصول اعمال شده است و با کد دیگری جمع نمی‌شود.
                    </small>
                  ) : (
                    <input name="coupon" placeholder="کد تخفیف اختیاری" />
                  ),
                  { plan },
                )
              ) : (
                <p>درگاه پرداخت هنوز فعال نشده است.</p>
              )}
            </>
          )}
        </section>
      ) : page === "support" ? (
        <section>
          {form(
            "ticket",
            "ارسال تیکت",
            <textarea name="body" placeholder="درخواست شما" required />,
          )}
          {data.entries
            .filter((e: any) => e.kind === "ticket")
            .map((e: any) => (
              <p key={e.id}>
                {e.body} ← {e.reply || "در انتظار پاسخ"}
              </p>
            ))}
        </section>
      ) : (
        <>
          <section>
            {user.avatar && (
              <img
                width="72"
                referrerPolicy="no-referrer"
                src={user.avatar}
                alt="تصویر پروفایل"
              />
            )}
            <h2>{user.name || user.phone}</h2>
            <p>
              آموزش · {names[user.plan] || "بدون دوره"}{" "}
              {user.plan && " · دائمی"}
            </p>
            <p>کیف پول · {user.credits} اعتبار</p>
            {data.allowances?.map((a: any) => (
              <p key={a.product + a.starts}>
                {names[a.product] ? "هدیهٔ آموزشی" : title(a.product)} ·{" "}
                {a.balance} اعتبار ·{" "}
                {new Date(a.starts).toLocaleDateString("fa-IR")} تا{" "}
                {new Date(a.ends).toLocaleDateString("fa-IR")}
              </p>
            ))}
            <button onClick={() => go("packages")}>تعرفه‌ها</button>
            {form(
              "profile",
              "ذخیره مشخصات",
              <>
                <input
                  name="name"
                  placeholder="نام نمایشی"
                  required
                  defaultValue={user.name}
                />
                <input
                  type="url"
                  name="avatar"
                  placeholder="نشانی HTTPS تصویر"
                  defaultValue={user.avatar}
                />
              </>,
            )}
            <button onClick={() => run("logout", {})}>{tr("خروج")}</button>
          </section>
          <section>
            <h2>ادامهٔ آموزش</h2>
            {Math.round(((data.progress[0]?.seconds || 0) / 730) * 100)}٪ از درس
            نمونه{" "}
            <button onClick={() => go("lesson")}>{tr("ادامه درس")}</button>
            <button onClick={() => go("support")}>{tr("تیکت\u200cها")}</button>
          </section>
          <section>
            <h2>{tr("گفت\u200cوگوهای اخیر")}</h2>
            <button onClick={() => go("chat")}>{tr("چت جدید")}</button>
            {data.entries
              .filter((e: any) => e.kind === "chat")
              .map((e: any) => (
                <details key={e.id}>
                  <summary>{JSON.parse(e.body)[0].slice(0, 60)}</summary>
                  {JSON.parse(e.body).map((m: string, i: number) => (
                    <p key={i}>{m}</p>
                  ))}
                  <button
                    onClick={() => {
                      sessionStorage.setItem("resume", e.body);
                      go("chat");
                    }}
                  >
                    ادامه
                  </button>
                  <button onClick={() => run("remove", { id: e.id })}>
                    {tr("حذف")}
                  </button>
                </details>
              ))}
          </section>
          {receipts}
        </>
      )}
    </main>
  );
}

export function Lessons({ lessons }: any) {
  const [active, open] = useState<any>();
  if (!lessons?.length) return null;
  return (
    <div className="container hub">
      <h2>درس‌های ویژه اعضا</h2>
      {lessons.map((item: any) => (
        <section key={item.id}>
          <button
            onClick={() =>
              request("read", { id: item.id })
                .then(open)
                .catch((e) => open({ id: item.id, body: e.message }))
            }
          >
            {item.title} · {names[item.plan]}
          </button>
          {active?.id === item.id && <p>{active.body}</p>}
        </section>
      ))}
    </div>
  );
}

function OwnerLogin() {
  const [setup, change] = useState(false),
    [busy, wait] = useState(false),
    [error, note] = useState("");
  return (
    <form
      className="auth-card mo-login owner-login"
      onSubmit={async (e) => {
        e.preventDefault();
        const d = Object.fromEntries(new FormData(e.currentTarget));
        if (setup && d.next !== d.repeat)
          return note("تکرار رمز با رمز جدید یکسان نیست.");
        wait(true);
        note("");
        try {
          const r = await request("owner", {
            username: d.username,
            password: d.password,
            next: d.next,
          });
          if (r.setup) {
            change(true);
            note("رمز جدید باید حداقل ۱۴ نویسه و متفاوت از کد اولیه باشد.");
          } else if (r.logged) location.reload();
        } catch {
          note(
            "ورود انجام نشد. نام کاربری و رمز را بررسی کنید. پس از چند تلاش ناموفق کمی صبر کنید.",
          );
        } finally {
          wait(false);
        }
      }}
    >
      <small>MO AI STUDIO</small>
      <h2>ورود مدیر</h2>
      <label>
        نام کاربری
        <input required name="username" dir="ltr" autoComplete="username" />
      </label>
      <label>
        {setup ? "کد اولیه" : "رمز عبور یا کد اولیه"}
        <input
          required
          type="password"
          name="password"
          dir="ltr"
          maxLength={128}
          autoComplete="current-password"
        />
      </label>
      {setup && (
        <>
          <label>
            رمز جدید
            <input
              type="password"
              name="next"
              autoComplete="new-password"
              required
              minLength={14}
              maxLength={128}
            />
          </label>
          <label>
            تکرار رمز
            <input
              type="password"
              name="repeat"
              autoComplete="new-password"
              required
              minLength={14}
              maxLength={128}
            />
          </label>
        </>
      )}
      <p role="status">{error}</p>
      <button disabled={busy}>
        {setup ? "ثبت رمز و ورود" : "ورود به مدیریت"}
      </button>
    </form>
  );
}
const groups: Record<string, string> = {
  course: "دوره‌های آموزشی",
  ai: "اشتراک هوش مصنوعی",
  wallet: "اعتبار اضافه",
};
function title(id: string) {
  if (names[id]) return "دورهٔ " + names[id];
  const [sku, n] = id.split("-");
  return sku === "credit"
    ? n + " اعتبار"
    : sku.toUpperCase() + " · " + n + " ماهه";
}
export function Pricing({ prices, buy, edit = false }: any) {
  const [tab, select] = useState("course"),
    [months, period] = useState(1);
  return (
    <section className="price-book">
      <header>
        <h2>{edit ? "مدیریت قیمت و تخفیف" : "تعرفه‌ها"}</h2>
        <small>تمام مبالغ به تومان</small>
      </header>
      <div className="price-nav">
        {Object.entries(groups).map(([id, label]) => (
          <button key={id} aria-pressed={tab === id} onClick={() => select(id)}>
            {label}
          </button>
        ))}
      </div>
      {tab === "ai" && (
        <div className="price-nav">
          {[1, 3, 12].map((n) => (
            <button
              key={n}
              aria-pressed={months === n}
              onClick={() => period(n)}
            >
              {n} ماهه
            </button>
          ))}
        </div>
      )}
      <p>
        {tab === "course"
          ? "خرید یک‌باره و دسترسی دائمی به آموزش. پایان هدیهٔ هوش مصنوعی روی دوره اثری ندارد."
          : tab === "ai"
            ? "مبلغ برای کل دورهٔ اشتراک است. اعتبار هر ماه در پایان همان ماه منقضی می‌شود."
            : "اعتبار اضافه تاریخ انقضا ندارد."}
      </p>
      {!prices.length && <p>برای دریافت تعرفه‌های به‌روز به سرور متصل شوید.</p>}
      {(tab !== "course" || edit) && (
        <div className="sku-list">
          {prices
            .filter(
              (p: any) => p.kind === tab && (!p.months || p.months === months),
            )
            .map((p: any) => (
              <Offer key={p.id} item={p} edit={edit} buy={buy} />
            ))}
        </div>
      )}
      {!edit && tab === "course" && (
        <button
          className="jump-course"
          onClick={() =>
            document.querySelector(".packages-grid")?.scrollIntoView()
          }
        >
          مقایسهٔ دوره‌ها ↓
        </button>
      )}
    </section>
  );
}
function Offer({ item, edit, buy }: any) {
  const [draft, update] = useState(item),
    [status, note] = useState(""),
    [saving, wait] = useState(false);
  const field = (key: string, label: string, min: number, max: number) => (
    <label>
      {label}
      <input
        type="number"
        min={min}
        max={max}
        inputMode="numeric"
        required
        value={draft[key]}
        onChange={(e) => {
          update({ ...draft, [key]: e.target.value });
          note("");
        }}
      />
    </label>
  );
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        if (!edit) return buy(item.id);
        wait(true);
        try {
          await request("price", {
            id: draft.id,
            price: +draft.price,
            sale: +draft.sale,
            gift: +draft.gift,
            units: +draft.units,
          });
          note("ذخیره شد");
          window.dispatchEvent(new Event("catalog-updated"));
        } catch (e) {
          note((e as Error).message);
        } finally {
          wait(false);
        }
      }}
    >
      <h3>{title(item.id)}</h3>
      {edit && (
        <>
          {field("price", "قیمت پایه", 1000, 200000000)}
          {field("sale", "تخفیف درصدی", 0, 90)}
          {draft.kind === "course" && field("gift", "روزهای هدیه", 0, 365)}
          {draft.kind !== "wallet" &&
            field(
              "units",
              draft.kind === "course" ? "اعتبار هدیه" : "اعتبار ماهانه",
              draft.kind === "course" ? 0 : 1,
              1000000,
            )}
        </>
      )}
      {!edit && (
        <p>
          {draft.units.toLocaleString("fa-IR")} اعتبار{" "}
          {draft.months ? "در هر ماه" : "دائمی"}
        </p>
      )}
      {+draft.sale > 0 && (
        <span>
          <del>{money(+draft.price)}</del> · {draft.sale}٪ تخفیف
        </span>
      )}
      <strong>
        {money(Math.round((draft.price * (100 - draft.sale)) / 100))}
      </strong>
      <button disabled={saving}>
        {edit ? "ذخیره تغییرات" : "بررسی سفارش"}
      </button>
      <small role="status">{status}</small>
    </form>
  );
}
