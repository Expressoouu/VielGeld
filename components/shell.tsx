"use client";

import { Moon, Sun } from "lucide-react";
import { useTheme } from "next-themes";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { MonthNav } from "@/components/month-nav";
import { useMonth } from "@/lib/hooks";
import { swipeStep } from "@/lib/swipe";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";

const tabs = [
  { href: "/", label: "Month" },
  { href: "/plan", label: "Plan" },
  { href: "/stats", label: "Stats" },
];

export function Shell({ children }: { children: React.ReactNode }) {
  const month = useMonth();
  const path = usePathname();
  const { resolvedTheme, setTheme } = useTheme();
  const go = (href: string, mo = month) => `${href}?m=${mo}`;

  // Slide direction for the page-change animation, derived during render from what changed:
  // switching tabs follows tab order, stepping months follows time (>0 = came from the right).
  const idx = tabs.findIndex((t) => t.href === path);
  const [nav, setNav] = useState({ path, month, idx, dir: 0 });
  if (nav.path !== path || nav.month !== month) {
    setNav({ path, month, idx, dir: nav.path !== path ? Math.sign(idx - nav.idx) : month > nav.month ? 1 : -1 });
  }

  // Swipe left/right anywhere on the page to move between tabs (not when starting on a form field, so text selection still works, or on a row with its own swipe).
  const router = useRouter();
  const touch = useRef<{ x: number; y: number } | null>(null);
  const onTouchStart = (e: React.TouchEvent) => {
    const onField = (e.target as HTMLElement).closest("input, select, textarea, [data-swipe]");
    touch.current = e.touches.length === 1 && !onField ? { x: e.touches[0].clientX, y: e.touches[0].clientY } : null;
  };
  const onTouchEnd = (e: React.TouchEvent) => {
    const t0 = touch.current;
    touch.current = null;
    if (!t0) return;
    const step = swipeStep(e.changedTouches[0].clientX - t0.x, e.changedTouches[0].clientY - t0.y);
    const next = tabs[tabs.findIndex((t) => t.href === path) + step];
    if (step && next) router.push(go(next.href));
  };

  const tabLinks = (cls: string) =>
    tabs.map(({ href, label }) => (
      <Link
        key={href}
        href={go(href)}
        aria-current={path === href ? "page" : undefined}
        className={cn("label border-transparent hover:text-foreground", cls, path === href && "border-primary text-foreground")}
      >
        {label}
      </Link>
    ));

  return (
    // flex-1 main below, so the whole screen is swipeable, not just the content.
    <div className="flex min-h-dvh touch-pan-y flex-col" onTouchStart={onTouchStart} onTouchEnd={onTouchEnd}>
      <header className="sticky top-0 z-10 border-b bg-background/90 pt-[env(safe-area-inset-top)] backdrop-blur">
        <div className="mx-auto flex max-w-[1680px] items-center gap-8 px-2 md:px-12">
          <div className="md:hidden">
            <MonthNav />
          </div>
          <span className="hidden font-bold tracking-tight md:block">VielGeld</span>
          <nav className="hidden gap-6 md:flex">{tabLinks("border-b-[3px] pt-5 pb-4")}</nav>
          <Button
            variant="ghost"
            size="icon"
            className="ml-auto"
            aria-label="Toggle theme"
            onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}
          >
            <Sun className="hidden size-4 dark:block" />
            <Moon className="size-4 dark:hidden" />
          </Button>
        </div>
      </header>
      <main className="mx-auto w-full max-w-[1680px] flex-1 p-4 pb-[calc(5.5rem+env(safe-area-inset-bottom))] md:px-12 md:py-10">
        {/* Remounting on tab/month change replays the slide-in, like WorkoutLog's day swipe. */}
        <div
          key={`${path}${month}`}
          className={cn(
            "animate-in space-y-10 fade-in duration-200 motion-reduce:animate-none",
            nav.dir > 0 && "slide-in-from-right-8",
            nav.dir < 0 && "slide-in-from-left-8",
          )}
        >
          {children}
        </div>
      </main>
      <nav className="fixed inset-x-0 bottom-0 z-10 grid grid-cols-3 border-t bg-background/90 pb-[env(safe-area-inset-bottom)] text-center backdrop-blur md:hidden">
        {tabLinks("border-t-[3px] pt-3.5 pb-4")}
      </nav>
    </div>
  );
}
