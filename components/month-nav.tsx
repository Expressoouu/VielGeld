"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { addMonths } from "@/lib/budget";
import { useMonth } from "@/lib/hooks";

export function MonthNav() {
  const month = useMonth();
  const path = usePathname();
  const [y, m] = month.split("-").map(Number);
  const link = (by: number, label: string, Icon: typeof ChevronLeft) => (
    <Link href={`${path}?m=${addMonths(month, by)}`} aria-label={label} className="shrink-0 p-3">
      <Icon className="size-4" />
    </Link>
  );
  return (
    <div className="flex items-center">
      {link(-1, "Previous month", ChevronLeft)}
      <span className="label text-foreground">{new Date(y, m - 1).toLocaleDateString("en", { month: "long", year: "numeric" })}</span>
      {link(1, "Next month", ChevronRight)}
    </div>
  );
}
