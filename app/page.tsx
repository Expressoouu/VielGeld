"use client";

import { Lock, LockOpen, Pencil, ThumbsDown, ThumbsUp, Trash2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { CategorySelect } from "@/components/category-select";
import { PageHead } from "@/components/page-head";
import { SwipeRow } from "@/components/swipe-row";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { daysIn, fixedFor, isoDate, isPaid, partsOf, splitExpense, summarize } from "@/lib/budget";
import { db, newId, type Expense, type Part, type Rating } from "@/lib/db";
import { useMonth, useMonthData } from "@/lib/hooks";
import { fmt, toCents } from "@/lib/money";

export default function MonthPage() {
  const month = useMonth();
  const data = useMonthData(month);
  const [editing, setEditing] = useState<Expense | null>(null);
  const [byCat, setByCat] = useState(false); // flip the Expenses card between the dated list and per-category totals
  const [openCat, setOpenCat] = useState<string | null>(null); // category expanded in the by-category view
  const [unlocked, setUnlocked] = useState(false); // ticking a payment needs an unlock first, and it re-locks after each tick
  const [splits, setSplits] = useState<(Partial<Part> & { key: string })[]>([]); // extra category rows in the expense form
  if (!data) return null;

  const { categories, fixed, expenses, income, carry, paid, goal } = data;
  const s = summarize(month, fixed, expenses, income, new Date(), carry, paid, goal);
  const due = fixedFor(fixed, month).sort((a, b) => a.day - b.day);
  const name = (id: string) => categories.find((c) => c.id === id)?.name ?? "?";
  // Paid fixed payments are listed with the expenses, on their due day; they're managed above and on the Plan tab.
  const rows = [
    ...expenses.map((e) => ({ ...e, isFixed: false })),
    ...due
      .filter((f) => isPaid(f, month, new Date(), paid))
      .map((f) => ({ ...f, date: `${month}-${String(Math.min(f.day, daysIn(month))).padStart(2, "0")}`, isFixed: true })),
  ];
  const totals = new Map<string, number>();
  for (const p of rows.flatMap(partsOf)) totals.set(p.categoryId, (totals.get(p.categoryId) ?? 0) + p.amount);
  const today = isoDate(new Date());
  const defaultDate = today.startsWith(month) ? today : `${month}-01`;

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = e.currentTarget;
    const v = new FormData(f);
    const title = String(v.get("title")).trim();
    const amount = toCents(String(v.get("amount")));
    if (!title || !(amount > 0)) return toast.error("Enter a title and an amount above 0");
    const cats = v.getAll("partCategory");
    const carved = v.getAll("partAmount").map((a, i) => ({ amount: toCents(String(a)), categoryId: String(cats[i]) }));
    const split = splitExpense(amount, String(v.get("category")), carved);
    if (!split) return toast.error("Each split needs an amount above 0, and together no more than the total");
    const row = { title, amount, ...split, date: String(v.get("date")) };
    if (editing) {
      await db.expenses.update(editing.id, row);
      return startEdit(null); // changes the form key, which remounts it empty
    }
    await db.expenses.add({ ...row, id: newId() });
    f.reset();
    setSplits([]);
    (f.elements.namedItem("title") as HTMLInputElement).focus();
  }

  function startEdit(e: Expense | null) {
    setEditing(e);
    // the main category keeps the remainder, so only the other parts get their own rows
    setSplits(e?.parts?.filter((p) => p.categoryId !== e.categoryId).map((p) => ({ ...p, key: p.categoryId })) ?? []);
  }

  async function togglePaid(id: string, isOn: boolean) {
    const key = `paid:${month}:${id}`;
    await (isOn ? db.settings.delete(key) : db.settings.put({ key, value: "1" }));
    setUnlocked(false);
  }

  // Rating the same way twice clears it.
  const rate = (e: Expense, rating: Rating) => db.expenses.update(e.id, { rating: e.rating === rating ? undefined : rating });

  async function addIncome(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = e.currentTarget;
    const v = new FormData(f);
    const title = String(v.get("title")).trim();
    const amount = toCents(String(v.get("amount")));
    if (!title || !(amount > 0)) return toast.error("Enter a source and an amount above 0");
    await db.income.add({ id: newId(), title, amount, date: String(v.get("date")) });
    f.reset();
  }

  return (
    <>
      <PageHead label="Month">
        <p className="label">Current balance</p>
        {/* red means you are in the minus, so a positive balance stays in ink */}
        <p className={`display break-words ${s.remaining < 0 ? "text-accent-ink" : ""}`}>{fmt(s.remaining)}</p>
        {carry !== 0 && (
          <p className="lede mt-1">
            <span className={carry < 0 ? "text-accent-ink" : ""}>{fmt(carry)}</span> carried over.
          </p>
        )}
        <dl className="mt-5 grid grid-cols-2 gap-x-6 gap-y-4 lg:grid-cols-4">
          {(
            [
              ["Net", s.net, s.net < 0, s.goal > 0 ? `saving ${fmt(s.saved)}${s.saved < s.goal ? ` of ${fmt(s.goal)}` : ""}` : ""],
              ["Fixed", s.fixedTotal, false, s.pendingTotal > 0 ? `${fmt(s.pendingTotal)} to go` : ""],
              ["Spent", s.variableTotal, false, ""],
              ...(s.safePerDay !== null ? [["Safe per day", s.safePerDay, false, ""] as const] : []),
            ] as const
          ).map(([label, v, minus, note]) => (
            <div key={label} className="flex min-w-0 flex-col">
              <dt className="label order-2">{label}</dt>
              <dd className={`order-1 font-mono text-xl tabular-nums md:text-3xl ${minus ? "text-accent-ink" : ""}`}>{fmt(v)}</dd>
              {note && <dd className="order-3 text-xs text-muted-foreground">{note}</dd>}
            </div>
          ))}
        </dl>
        {!carry && !income.length && !expenses.length && <p className="lede mt-4">Set your current balance on the Plan tab.</p>}
      </PageHead>

      {/* phone order: add, payments, income, expenses. Wide: expenses left (7), the rest right (4). */}
      <div className="grid items-start gap-x-6 gap-y-10 lg:grid-cols-12">
      <div className="flex min-w-0 flex-col gap-10 lg:col-span-4 lg:col-start-9 lg:row-start-1">
      {/* key remounts the form when switching between add/edit or months so defaults reset */}
      <form id="expense-form" key={`${month}-${editing?.id ?? "new"}`} onSubmit={submit} className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-2 border-t-2 border-foreground pt-3">
        <h2 className="col-span-2 text-xl font-medium tracking-tight">{editing ? "Edit expense" : "Add expense"}</h2>
        <Input name="title" placeholder="What?" className="col-span-2" autoComplete="off" defaultValue={editing?.title} />
        <Input
          name="amount"
          placeholder="Amount"
          inputMode="decimal"
          autoComplete="off"
          defaultValue={editing ? editing.amount / 100 : undefined}
        />
        <CategorySelect name="category" categories={categories} defaultValue={editing?.categoryId ?? categories.at(-1)?.id} />
        {splits.map((p) => (
          <div key={p.key} className="col-span-2 flex min-w-0 items-center gap-2">
            <Input
              name="partAmount"
              placeholder="Part"
              aria-label="Split amount"
              inputMode="decimal"
              autoComplete="off"
              className="min-w-0 flex-1"
              defaultValue={p.amount ? p.amount / 100 : undefined}
            />
            <div className="min-w-0 flex-1">
              <CategorySelect name="partCategory" aria-label="Split category" categories={categories} defaultValue={p.categoryId ?? categories[0]?.id} />
            </div>
            <Button type="button" variant="ghost" size="icon" aria-label="Remove split" onClick={() => setSplits(splits.filter((x) => x.key !== p.key))}>
              <Trash2 className="size-4" />
            </Button>
          </div>
        ))}
        {splits.length > 0 && <p className="col-span-2 text-xs text-muted-foreground">Amount is the total; the first category gets what&apos;s left.</p>}
        <Button type="button" variant="outline" className="col-span-2" onClick={() => setSplits([...splits, { key: newId() }])}>
          Split by category
        </Button>
        <Input name="date" type="date" className="col-span-2 min-w-0 appearance-none text-left" defaultValue={editing?.date ?? defaultDate} />
        <div className="col-span-2 flex min-w-0 gap-2">
          <Button type="submit" className="min-w-0 flex-1 px-2">
            {editing ? "Save" : "Add expense"}
          </Button>
          {editing && (
            <Button type="button" variant="outline" onClick={() => startEdit(null)}>
              Cancel
            </Button>
          )}
        </div>
      </form>

      {due.length > 0 && (
        <Card size="sm">
          <CardHeader>
            <CardTitle>Upcoming payments</CardTitle>
            <CardAction>
              <Button variant="ghost" size="icon" aria-label={unlocked ? "Lock payments" : "Unlock to tick payments"} onClick={() => setUnlocked(!unlocked)}>
                {unlocked ? <LockOpen className="size-4" /> : <Lock className="size-4" />}
              </Button>
            </CardAction>
          </CardHeader>
          <CardContent className="divide-y">
            {due.map((f) => {
              const done = isPaid(f, month, new Date(), paid);
              const auto = done && !paid.has(f.id); // date passed: can't be un-ticked
              return (
                <label key={f.id} className={`flex items-center gap-3 py-2.5 ${done ? "text-muted-foreground line-through" : ""}`}>
                  <input
                    type="checkbox"
                    checked={done}
                    disabled={!unlocked || auto}
                    onChange={() => togglePaid(f.id, done)}
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate">{f.title}</span>
                    <span className="block text-xs">due {Math.min(f.day, daysIn(month))}.</span>
                  </span>
                  <span className="shrink-0 font-mono tabular-nums">{fmt(f.amount)}</span>
                </label>
              );
            })}
          </CardContent>
        </Card>
      )}
      <Card>
        <CardHeader>
          <CardTitle>Income</CardTitle>
        </CardHeader>
        <CardContent>
          {[...income]
            .sort((a, b) => b.date.localeCompare(a.date))
            .map((i) => (
              <div key={i.id} className="flex items-center justify-between gap-2 border-b py-2">
                <div className="min-w-0">
                  <div className="truncate">{i.title}</div>
                  <div className="text-xs text-muted-foreground">{i.date.slice(8)}.</div>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  <span className="font-mono tabular-nums">{fmt(i.amount)}</span>
                  <Button variant="ghost" size="icon" aria-label={`Delete ${i.title}`} onClick={() => db.income.delete(i.id)}>
                    <Trash2 className="size-4" />
                  </Button>
                </div>
              </div>
            ))}
          <form key={`${month}-income`} onSubmit={addIncome} className="mt-3 grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-2">
            <Input name="title" placeholder="Source (e.g. Salary)" className="col-span-2" autoComplete="off" />
            <Input name="amount" placeholder="Amount" inputMode="decimal" autoComplete="off" />
            <Input name="date" type="date" className="min-w-0 appearance-none text-left" defaultValue={defaultDate} />
            <Button type="submit" variant="outline" className="col-span-2">
              Add income
            </Button>
          </form>
        </CardContent>
      </Card>

      </div>

      <Card className="min-w-0 lg:col-span-7 lg:row-start-1">
        <CardHeader>
          <CardTitle>Expenses</CardTitle>
          <CardAction>
            <Button variant="outline" size="sm" onClick={() => setByCat((v) => !v)}>
              {byCat ? "By date" : "By category"}
            </Button>
          </CardAction>
        </CardHeader>
        <CardContent className="divide-y [&>*]:py-2.5">
          {byCat
            ? [...totals].sort((a, b) => b[1] - a[1]).map(([id, amount]) => (
                <div key={id}>
                  <button
                    type="button"
                    aria-expanded={openCat === id}
                    className="flex w-full items-center justify-between gap-2 text-left"
                    onClick={() => setOpenCat(openCat === id ? null : id)}
                  >
                    <span className="min-w-0 truncate">{name(id)}</span>
                    <span className="shrink-0 font-mono tabular-nums">{fmt(amount)}</span>
                  </button>
                  {openCat === id &&
                    rows
                      // a split expense shows up under each of its categories, with that category's share
                      .flatMap((e) => partsOf(e).filter((p) => p.categoryId === id).map((p) => ({ ...e, amount: p.amount })))
                      .sort((a, b) => b.date.localeCompare(a.date))
                      .map((e) => (
                        <div key={e.id} className="flex items-center justify-between gap-2 pl-4 pt-1 text-xs text-muted-foreground">
                          <span className="min-w-0 truncate">
                            {e.date.slice(8)}. · {e.title}
                          </span>
                          <span className="shrink-0">{fmt(e.amount)}</span>
                        </div>
                      ))}
                </div>
              ))
            : [...rows]
            .sort((a, b) => b.date.localeCompare(a.date))
            .map((e, i, arr) => {
              const row = (
                <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-1">
                    <span className="truncate">{e.title}</span>
                    {"rating" in e && e.rating === "good" && <ThumbsUp aria-label="Good" className="size-3 shrink-0" />}
                    {"rating" in e && e.rating === "bad" && <ThumbsDown aria-label="Bad" className="size-3 shrink-0 text-accent-ink" />}
                  </div>
                  <div className="text-xs text-muted-foreground">
                    {e.date.slice(8)}. · {partsOf(e).map((p) => (partsOf(e).length > 1 ? `${name(p.categoryId)} ${fmt(p.amount)}` : name(p.categoryId))).join(", ")}
                    {e.isFixed && " · Fixed"}
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  <span className="font-mono tabular-nums">{fmt(e.amount)}</span>
                  {e.isFixed ? (
                    // spacer keeps amounts aligned with rows that have two buttons
                    <span className="w-23 shrink-0" />
                  ) : (
                    <>
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-label={`Edit ${e.title}`}
                        onClick={() => {
                          startEdit(e);
                          document.getElementById("expense-form")?.scrollIntoView({ block: "center" });
                        }}
                      >
                        <Pencil className="size-4" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-label={`Delete ${e.title}`}
                        onClick={() => {
                          if (editing?.id === e.id) startEdit(null);
                          db.expenses.delete(e.id);
                        }}
                      >
                        <Trash2 className="size-4" />
                      </Button>
                    </>
                  )}
                </div>
                </div>
              );
              return (
                <div key={e.id} className={i > 0 && arr[i - 1].date !== e.date ? "border-t-foreground" : ""}>
                  {e.isFixed ? (
                    row
                  ) : (
                    <SwipeRow label={`${e.title}, ${"rating" in e && e.rating ? e.rating : "not rated"}. Right arrow marks good, left arrow bad.`} onRate={(r) => rate(e, r)}>
                      {row}
                    </SwipeRow>
                  )}
                </div>
              );
            })}
          {!rows.length && <p className="text-sm text-muted-foreground">Nothing yet this month.</p>}
        </CardContent>
      </Card>
      </div>
    </>
  );
}
