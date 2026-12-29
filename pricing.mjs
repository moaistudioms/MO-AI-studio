import { sql, one } from "./store.mjs";
for (const q of [
  "alter table catalog add column if not exists kind text default 'course'",
  "alter table catalog add column if not exists months int default 0",
  "alter table catalog add column if not exists units int default 0",
  "alter table catalog add column if not exists sale int default 0",
  "alter table catalog add column if not exists gift int default 0",
  "alter table orders add column if not exists details jsonb",
  "alter table orders alter column amount type bigint",
  "create table if not exists allowances(id text primary key,owner text,product text,starts timestamptz,ends timestamptz,balance int)",
  "create index if not exists active_allowances on allowances(owner,ends)",
])
  await sql(q);
await sql(
  "insert into catalog(id,price,kind) values('course-settings-v1',0,'migration') on conflict do nothing returning id",
).then(async (r) => {
  if (r.length)
    await sql(
      "update catalog set gift=case id when 'gold' then 30 when 'silver' then 15 else 7 end,units=100 where kind='course'",
    );
});
for (const [name, price, units] of [
  ["creator", 299000, 1000],
  ["pro", 699000, 3000],
  ["business", 1499000, 8000],
]) {
  for (const months of [1, 3, 12])
    await sql(
      "insert into catalog(id,price,kind,months,units) values($1,$2,'ai',$3,$4) on conflict do nothing",
      name + "-" + months,
      price * months,
      months,
      units,
    );
}
for (const n of [500, 1000, 3000])
  await sql(
    "insert into catalog(id,price,kind,units) values($1,$2,'wallet',$3) on conflict do nothing",
    "credit-" + n,
    n * 300,
    n,
  );
export const prices = () =>
  sql(
    "select *,round(price*(100-sale)/100.0)::int as final from catalog where kind!='migration' order by kind,price",
  );
export const balances = (phone) =>
  sql(
    "select product,starts,ends,balance from allowances where owner=$1 and ends>now() order by starts",
    phone,
  );
export async function spend(phone) {
  const row = await one(
    `update allowances set balance=balance-1 where id=(select id from allowances where owner=$1 and starts<=now() and ends>now() and balance>0 order by ends limit 1 for update) and balance>0 returning id`,
    phone,
  );
  if (row)
    return () =>
      sql("update allowances set balance=balance+1 where id=$1", row.id);
  if (
    await one(
      "update members set credits=credits-1 where phone=$1 and credits>0 returning phone",
      phone,
    )
  )
    return () =>
      sql("update members set credits=credits+1 where phone=$1", phone);
}
export async function settle(row, reference) {
  const item = row.details || { kind: "course", gift: 0, units: 0, months: 0 };
  const common = `with paid as (update orders set ref=$1 where id=$2 and ref is null returning owner,plan,id)`;
  if (item.kind === "wallet")
    return sql(
      common +
        " update members m set credits=credits+$3 from paid where m.phone=paid.owner",
      reference,
      row.id,
      item.units,
    );
  if (item.kind === "ai")
    return sql(
      common +
        `,
 period as (select p.*,greatest(now(),(select max(ends) from allowances where owner=p.owner and product not in ('bronze','silver','gold'))) as start_at from paid p)
 insert into allowances select id||':'||i,owner,plan,start_at+i*interval '1 month',start_at+(i+1)*interval '1 month',$4 from period cross join generate_series(0,$3::int-1) i`,
      reference,
      row.id,
      item.months,
      item.units,
    );
  await sql(
    common +
      `, gift as (insert into allowances select id,owner,plan,now(),now()+$3::int*interval '1 day',$4 from paid where $3::int>0)
 update members m set plan=case when m.plan='gold' or (m.plan='silver' and p.plan='bronze') then m.plan else p.plan end,expires=null from paid p where m.phone=p.owner`,
    reference,
    row.id,
    item.gift,
    item.units,
  );
}
