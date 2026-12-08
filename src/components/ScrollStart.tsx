"use client";
import { useEffect, useRef, type ReactNode } from "react";

/**
 * A sideways-scrolling box that starts scrolled to the element marked `data-scroll-start`, so the month's first day
 * is next to the sticky name column and the earlier days are a scroll to the left. Give it a `key` that changes with
 * the period so it starts in the right place again after Previous or Next.
 */
export function ScrollStart({ className, children }: { className?: string; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const box = ref.current;
    const start = box?.querySelector<HTMLElement>("[data-scroll-start]");
    if (!box || !start) return;
    const sticky = box.querySelector<HTMLElement>("[data-scroll-sticky]");
    const offset = start.getBoundingClientRect().left - box.getBoundingClientRect().left + box.scrollLeft - (sticky?.offsetWidth ?? 0);
    box.scrollLeft = Math.max(0, offset);
  }, []);
  return <div ref={ref} className={className}>{children}</div>;
}
