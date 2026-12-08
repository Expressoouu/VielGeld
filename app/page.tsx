"use client";

import { Lock, LockOpen, Pencil, ThumbsDown, ThumbsUp, Trash2 } from "lucide-react";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { CategorySelect } from "@/components/category-select";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { daysIn, fixedFor, isoDate, isPaid, partsOf, splitExpense, summarize } from "@/lib/budget";
import { db, newId, type Expense, type Part, type Rating } from "@/lib/db";
import { useMonth, useMonthData } from "@/lib/hooks";
import { fmt, toCents } from "@/lib/money";
import { swipeStep } from "@/lib/swipe";

export default function MonthPage() {
  const month = useMonth();
  const data = useMonthData(month);
  const [editing, setEditing] = useState<Expense | null>(null);
  const [byCat, setByCat] = useState(false); // flip the Expenses card between the dated list and per-category totals
  const [openCat, setOpenCat] = useState<string | null>(null); // category expanded in the by-category view
  const [unlocked, setUnlocked] = useState(false); // ticking a payment needs an unlock first, and it re-locks after each tick
  const [splits, setSplits] = useState<(Partial<Part> & { key: string })[]>([]); // extra category rows in the expense form
  const touch = useRef<{ x: number; y: number } | null>(null);
  if (!data) return null;

  const { categories, fixed, expenses, income, carry, paid } = data;
  const s = summarize(month, fixed, expenses, income, new Date(), carry, paid);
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

  // Swipe right = good, left = bad; arrow keys do the same without a touchscreen.
  const swipeProps = (e: Expense) => ({
    "data-swipe": true, // keeps the shell from also switching tabs
    tabIndex: 0,
    "aria-label": `${e.title}, ${e.rating ?? "not rated"}. Right arrow marks good, left arrow bad.`,
    role: "group",
    onTouchStart: (t: React.TouchEvent) => {
      touch.current = t.touches.length === 1 ? { x: t.touches[0].clientX, y: t.touches[0].clientY } : null;
    },
    onTouchEnd: (t: React.TouchEvent) => {
      const t0 = touch.current;
      touch.current = null;
      if (!t0) return;
      const step = swipeStep(t.changedTouches[0].clientX - t0.x, t.changedTouches[0].clientY - t0.y);
      if (step) rate(e, step < 0 ? "good" : "bad");
    },
    onKeyDown: (k: React.KeyboardEvent) => {
      if (k.key === "ArrowRight") rate(e, "good");
      if (k.key === "ArrowLeft") rate(e, "bad");
    },
  });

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
      <div className="grid grid-cols-2 gap-3">
        {[
          ["Current balance", s.remaining],
          ["Net", s.remaining - s.pendingTotal],
          ["Fixed", s.fixedTotal],
          ["Spent", s.variableTotal],
        ].map(([label, v]) => (
          <Card key={label} size="sm">
            <CardContent>
              <div className="text-sm text-muted-foreground">{label}</div>
              <div className={`text-lg font-semibold ${(v as number) < 0 && label !== "Spent" && label !== "Fixed" ? "text-destructive" : ""}`}>
                {fmt(v as number)}
              </div>
            </CardContent>
          </Card>
        ))}
      </div>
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
          <CardContent className="space-y-2">
            {due.map((f) => {
              const done = isPaid(f, month, new Date(), paid);
              const auto = done && !paid.has(f.id); // date passed: can't be un-ticked
              return (
                <label key={f.id} className={`flex items-center gap-2 ${done ? "text-muted-foreground line-through" : ""}`}>
                  <input
                    type="checkbox"
                    className="size-4 shrink-0"
                    checked={done}
                    disabled={!unlocked || auto}
                    onChange={() => togglePaid(f.id, done)}
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate">{f.title}</span>
                    <span className="block text-xs">due {Math.min(f.day, daysIn(month))}.</span>
                  </span>
                  <span className="shrink-0">{fmt(f.amount)}</span>
                </label>
              );
            })}
          </CardContent>
        </Card>
      )}
      {carry !== 0 && (
        <p className="text-center text-sm text-muted-foreground">
          Carried over: <b className={carry < 0 ? "text-destructive" : "text-foreground"}>{fmt(carry)}</b>
        </p>
      )}
      {s.safePerDay !== null && (
        <p className="text-center text-sm text-muted-foreground">
          Safe to spend: <b className="text-foreground">{fmt(s.safePerDay)}</b> / day
        </p>
      )}
      {!carry && !income.length && !expenses.length && (
        <p className="text-center text-sm text-muted-foreground">Set your current balance on the Plan tab.</p>
      )}

      {/* key remounts the form when switching between add/edit or months so defaults reset */}
      <form key={`${month}-${editing?.id ?? "new"}`} onSubmit={submit} className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-2">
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

      <Card>
        <CardHeader>
          <CardTitle>Income</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2">
          {[...income]
            .sort((a, b) => b.date.localeCompare(a.date))
            .map((i) => (
              <div key={i.id} className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="truncate">{i.title}</div>
                  <div className="text-xs text-muted-foreground">{i.date.slice(8)}.</div>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  {fmt(i.amount)}
                  <Button variant="ghost" size="icon" aria-label={`Delete ${i.title}`} onClick={() => db.income.delete(i.id)}>
                    <Trash2 className="size-4" />
                  </Button>
                </div>
              </div>
            ))}
          <form key={`${month}-income`} onSubmit={addIncome} className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-2">
            <Input name="title" placeholder="Source (e.g. Salary)" className="col-span-2" autoComplete="off" />
            <Input name="amount" placeholder="Amount" inputMode="decimal" autoComplete="off" />
            <Input name="date" type="date" className="min-w-0 appearance-none text-left" defaultValue={defaultDate} />
            <Button type="submit" className="col-span-2">
              Add income
            </Button>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Expenses</CardTitle>
          <CardAction>
            <Button variant="outline" size="sm" onClick={() => setByCat((v) => !v)}>
              {byCat ? "By date" : "By category"}
            </Button>
          </CardAction>
        </CardHeader>
        <CardContent className="space-y-2">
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
                    <span className="shrink-0">{fmt(amount)}</span>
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
            .map((e, i, arr) => (
              <div
                key={e.id}
                {...(e.isFixed ? {} : swipeProps(e))}
                className={`flex items-center justify-between gap-2 ${i > 0 && arr[i - 1].date !== e.date ? "border-t border-primary pt-2" : ""}`}
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1">
                    <span className="truncate">{e.title}</span>
                    {"rating" in e && e.rating === "good" && <ThumbsUp aria-label="Good" className="size-3 shrink-0 text-green-600" />}
                    {"rating" in e && e.rating === "bad" && <ThumbsDown aria-label="Bad" className="size-3 shrink-0 text-destructive" />}
                  </div>
                  <div className="text-xs text-muted-foreground">
                    {e.date.slice(8)}. · {partsOf(e).map((p) => (partsOf(e).length > 1 ? `${name(p.categoryId)} ${fmt(p.amount)}` : name(p.categoryId))).join(", ")}
                    {e.isFixed && " · Fixed"}
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  {fmt(e.amount)}
                  {e.isFixed ? (
                    // spacer keeps amounts aligned with rows that have two buttons
                    <span className="w-17 shrink-0" />
                  ) : (
                    <>
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-label={`Edit ${e.title}`}
                        onClick={() => {
                          startEdit(e);
                          window.scrollTo({ top: 0 });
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
            ))}
          {!rows.length && <p className="text-sm text-muted-foreground">Nothing yet this month.</p>}
        </CardContent>
      </Card>

    </>
  );
}
