"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import Link from "next/link";
import { type KeyboardEvent, type ReactNode, useRef, useState } from "react";

export interface Screen {
  id: string;
  label: string;
  /** The label links here (a public page the screen shows). */
  href?: string;
  /** What the screen shows, for screen readers (the drawing itself is decoration). */
  description: string;
  node: ReactNode;
}

/**
 * The hero's portal showcase: a slider of portal screens with ‹ › arrows and dots, moved by the visitor, never on a timer.
 * All slides share one grid cell, so the frame keeps the tallest one's height and nothing jumps.
 * Phones can swipe; the page itself never scrolls sideways (docs/brand.md §7).
 */
export function HeroShowcase({ screens }: { screens: Screen[] }) {
  const [active, setActive] = useState(0);
  const touchX = useRef<number | null>(null);
  const go = (step: number) => setActive((i) => (i + step + screens.length) % screens.length);

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === "ArrowRight") go(1);
    else if (event.key === "ArrowLeft") go(-1);
    else return;
    event.preventDefault();
  };

  const arrow =
    "grid size-10 shrink-0 place-items-center rounded-full border border-line bg-surface-raised text-ink transition-colors duration-150 hover:border-ink/40";

  return (
    <section aria-roledescription="carousel" aria-label="Student portal screens" onKeyDown={onKeyDown}>
      <div
        className="grid overflow-hidden rounded-2xl border border-line bg-surface shadow-[0_30px_80px_-40px_rgb(0_0_0/0.9)]"
        onTouchStart={(e) => (touchX.current = e.touches[0].clientX)}
        onTouchEnd={(e) => {
          if (touchX.current === null) return;
          const dx = e.changedTouches[0].clientX - touchX.current;
          if (Math.abs(dx) > 40) go(dx < 0 ? 1 : -1);
          touchX.current = null;
        }}
      >
        {screens.map((screen, i) => (
          <div
            key={screen.id}
            role="group"
            aria-roledescription="slide"
            aria-label={`${i + 1} of ${screens.length}: ${screen.label}`}
            aria-hidden={i !== active}
            className={`col-start-1 row-start-1 transition-opacity duration-200 motion-reduce:transition-none *:h-full *:border-b-0 ${i === active ? "opacity-100" : "invisible opacity-0"}`}
          >
            <p className="sr-only">{screen.description}</p>
            {screen.node}
          </div>
        ))}
      </div>

      <div className="mt-3 flex items-center gap-3">
        <button type="button" onClick={() => go(-1)} aria-label="Previous screen" className={arrow}>
          <ChevronLeft aria-hidden className="size-5" />
        </button>
        <div className="flex min-w-0 flex-1 flex-col items-center gap-1.5">
          <p aria-live="polite" className="text-sm text-ink">
            {screens[active].href ? (
              <Link href={screens[active].href} className="underline decoration-ink/30 underline-offset-4 hover:decoration-current">
                {screens[active].label}
              </Link>
            ) : (
              screens[active].label
            )}
          </p>
          <div className="flex gap-1.5">
            {screens.map((screen, i) => (
              <button
                key={screen.id}
                type="button"
                onClick={() => setActive(i)}
                aria-label={`Show ${screen.label}`}
                aria-current={i === active}
                className="grid size-6 place-items-center"
              >
                <span className={`block h-1.5 rounded-full transition-all duration-200 ${i === active ? "w-5 bg-gold" : "w-1.5 bg-ink/30"}`} />
              </button>
            ))}
          </div>
        </div>
        <button type="button" onClick={() => go(1)} aria-label="Next screen" className={arrow}>
          <ChevronRight aria-hidden className="size-5" />
        </button>
      </div>
    </section>
  );
}
