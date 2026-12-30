"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { Bar, CartesianGrid, ComposedChart, Line, LineChart, ReferenceLine, XAxis, YAxis } from "recharts";
import { PageHead } from "@/components/page-head";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ChartContainer, ChartTooltip, ChartTooltipContent } from "@/components/ui/chart";
import { addMonths, carryOver, fixedFor, summarize } from "@/lib/budget";
import { db } from "@/lib/db";
import { useMonth, useMonthData } from "@/lib/hooks";
import { fmt } from "@/lib/money";

const money = (v: unknown) => fmt(Number(v) * 100); // chart data is in euros, fmt wants cents

export default function StatsPage() {
  const month = useMonth();
  const data = useMonthData(month);
  // Whole expense table is small (a student's year); group by month client-side.
  const all = useLiveQuery(() => db.expenses.toArray());
  if (!data || !all) return null;

  const { categories, fixed, expenses, income, allIncome, carry, paid } = data;
  const s = summarize(month, fixed, expenses, income, new Date(), carry, paid);
  const budget = s.income + carry; // what the month can spend, so the line chart's reference includes the rollover

  const cats = s.byCategory
    .map(([id, cents]) => ({ name: categories.find((c) => c.id === id)?.name ?? "?", value: cents / 100 }))
    .sort((a, b) => b.value - a.value);

  const months = Array.from({ length: 12 }, (_, i) => addMonths(month, i - 11)).map((m) => ({
    month: m.slice(2),
    spent:
      (fixedFor(fixed, m).reduce((t, f) => t + f.amount, 0) +
        all.filter((e) => e.date.startsWith(m)).reduce((t, e) => t + e.amount, 0)) /
      100,
    income: allIncome.filter((i) => i.date.startsWith(m)).reduce((t, i) => t + i.amount, 0) / 100,
    balance: carryOver(addMonths(m, 1), fixed, all, allIncome) / 100, // end of month
  }));
  const yMax = (vals: number[]) => Math.max(...vals, 1);

  const empty = !cats.length;
  // Only logged expenses can be rated, not fixed payments.
  const ratings = ([["Good", "good"], ["Bad", "bad"], ["Not rated", undefined]] as const).map(([label, rating]) => {
    const rows = expenses.filter((e) => e.rating === rating);
    return { label, count: rows.length, total: rows.reduce((t, e) => t + e.amount, 0) };
  });
  const cfg = {
    total: { label: "Spent", color: "var(--chart-1)" },
    spent: { label: "Spent", color: "var(--chart-1)" },
    income: { label: "Income", color: "var(--chart-3)" },
    balance: { label: "Balance", color: "var(--chart-2)" },
  };

  return (
    <>
      <PageHead label="Stats">
        <h1 className="display">Stats</h1>
      </PageHead>
      <div className="grid items-start gap-x-6 gap-y-10 lg:grid-cols-2">
      <Card className="min-w-0">
        <CardHeader>
          <CardTitle>By category</CardTitle>
        </CardHeader>
        <CardContent>
          {empty ? (
            <p className="text-sm text-muted-foreground">No data this month.</p>
          ) : (
            <ul>
              {cats.map((c, i) => (
                <li key={c.name} className="border-b py-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="min-w-0 truncate">{c.name}</span>
                    <span className="shrink-0 font-mono tabular-nums">{money(c.value)}</span>
                  </div>
                  {/* bar length is relative to the biggest category; only the top one is red */}
                  <div className={`mt-1.5 h-1 ${i ? "bg-muted-foreground" : "bg-primary"}`} style={{ width: `${(c.value / cats[0].value) * 100}%` }} />
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <Card className="min-w-0">
        <CardHeader>
          <CardTitle>Good vs bad</CardTitle>
        </CardHeader>
        <CardContent className="space-y-1 text-sm">
          {ratings.map((r) => (
            <div key={r.label} className="flex items-center justify-between gap-2">
              <span className="min-w-0 truncate">
                {r.label} ({r.count})
              </span>
              <span className="shrink-0">{fmt(r.total)}</span>
            </div>
          ))}
        </CardContent>
      </Card>

      <Card className="min-w-0">
        <CardHeader>
          <CardTitle>Spending through the month</CardTitle>
        </CardHeader>
        <CardContent>
          <ChartContainer config={cfg} className="h-48 w-full">
            <LineChart data={s.daily.map((d) => ({ day: d.day, total: d.total / 100 }))}>
              <CartesianGrid vertical={false} />
              <XAxis dataKey="day" tickLine={false} interval={4} />
              <YAxis hide domain={[0, yMax([budget / 100, s.daily.at(-1)!.total / 100])]} />
              <ChartTooltip content={<ChartTooltipContent formatter={(v) => money(v)} />} />
              {budget > 0 && <ReferenceLine y={budget / 100} strokeDasharray="4 4" label={{ value: "Budget", position: "insideTopLeft", fontSize: 11 }} />}
              <Line dataKey="total" type="stepAfter" stroke="var(--color-total)" strokeWidth={2} dot={false} />
            </LineChart>
          </ChartContainer>
        </CardContent>
      </Card>

      <Card className="min-w-0">
        <CardHeader>
          <CardTitle>Last 12 months</CardTitle>
        </CardHeader>
        <CardContent>
          <ChartContainer config={cfg} className="h-48 w-full">
            <ComposedChart data={months}>
              <CartesianGrid vertical={false} />
              <XAxis dataKey="month" tickLine={false} tickFormatter={(m: string) => m.slice(3)} />
              <YAxis hide domain={[(lo: number) => Math.min(lo, 0), (hi: number) => Math.max(hi, 1)]} />
              <ChartTooltip content={<ChartTooltipContent formatter={(v, n) => `${n}: ${money(v)}`} />} />
              <Bar dataKey="spent" fill="var(--color-spent)" />
              <Bar dataKey="income" fill="var(--color-income)" />
              <Line dataKey="balance" type="monotone" stroke="var(--color-balance)" strokeWidth={2} dot={false} />
            </ComposedChart>
          </ChartContainer>
        </CardContent>
      </Card>
      </div>
    </>
  );
}
