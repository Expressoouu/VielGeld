import { MonthNav } from "@/components/month-nav";

// Top of every page: 2px rule, label and month (3/12), content (9/12). On phones the month sits in the header.
export function PageHead({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <header className="grid gap-x-6 border-t-2 border-foreground pt-3 md:grid-cols-12">
      <div className="hidden md:col-span-3 md:block">
        <p className="label">{label}</p>
        <div className="-ml-3">
          <MonthNav />
        </div>
      </div>
      <div className="min-w-0 md:col-span-9">{children}</div>
    </header>
  );
}
