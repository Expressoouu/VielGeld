"use client";

import { ThumbsDown, ThumbsUp } from "lucide-react";
import { useRef, useState } from "react";
import type { Rating } from "@/lib/db";
import { cn } from "@/lib/utils";

const COMMIT = 80; // px of travel at which letting go rates the row

/** iOS Mail style: the row follows the finger, uncovering the action behind it, then springs back. Right = good, left = bad. */
export function SwipeRow({ label, onRate, children }: { label: string; onRate: (r: Rating) => void; children: React.ReactNode }) {
  const [dx, setDx] = useState(0);
  const [dragging, setDragging] = useState(false);
  // axis is locked by the first real movement, so scrolling the list never drags a row sideways
  const touch = useRef<{ x: number; y: number; axis?: "x" | "y" } | null>(null);
  const armed = Math.abs(dx) >= COMMIT;
  const Icon = dx > 0 ? ThumbsUp : ThumbsDown;

  const end = (commit: boolean) => {
    if (commit && armed) onRate(dx > 0 ? "good" : "bad");
    touch.current = null;
    setDragging(false);
    setDx(0);
  };

  return (
    <div
      data-swipe // keeps the shell from also switching tabs
      role="group"
      tabIndex={0}
      aria-label={label}
      className="relative -mx-(--card-spacing) overflow-hidden"
      onKeyDown={(k) => {
        if (k.key === "ArrowRight") onRate("good");
        if (k.key === "ArrowLeft") onRate("bad");
      }}
      onTouchStart={(t) => {
        if (t.touches.length === 1) touch.current = { x: t.touches[0].clientX, y: t.touches[0].clientY };
      }}
      onTouchMove={(t) => {
        const s = touch.current;
        if (!s) return;
        const x = t.touches[0].clientX - s.x;
        const y = t.touches[0].clientY - s.y;
        if (!s.axis && Math.hypot(x, y) > 10) s.axis = Math.abs(x) > Math.abs(y) ? "x" : "y";
        if (s.axis !== "x") return;
        setDragging(true);
        setDx(x);
      }}
      onTouchEnd={() => end(true)}
      onTouchCancel={() => end(false)}
    >
      {dx !== 0 && (
        <div
          aria-hidden
          className={cn(
            "absolute inset-0 flex items-center px-5",
            dx > 0 ? "justify-start bg-foreground text-background" : "justify-end bg-primary text-primary-foreground",
          )}
        >
          <Icon className={cn("size-5 transition-transform motion-reduce:transition-none", armed ? "scale-125" : "scale-75 opacity-60")} />
        </div>
      )}
      <div
        className={cn("relative bg-card px-(--card-spacing)", !dragging && "transition-transform duration-300 ease-out motion-reduce:transition-none")}
        style={{ transform: `translateX(${dx}px)` }}
      >
        {children}
      </div>
    </div>
  );
}
