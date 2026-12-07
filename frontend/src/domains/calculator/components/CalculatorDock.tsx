"use client";

import { GripVertical } from "lucide-react";
import { useRef, useState, type KeyboardEvent, type PointerEvent } from "react";

import { FinancialCalculator } from "./FinancialCalculator";

const WIDTH_KEY = "fip-calc-width";
const MIN = 320;
const DEFAULT = 360;
const MAX = 520;
/** What the mock keeps beside a docked calculator: page padding, question list, gaps and a 560px question. */
const KEEP = 848;
const STEP = 16;

/**
 * The calculator beside a mock question. Folds from the mock bar and resizes by its left edge or the keyboard
 * (← wider, → narrower, Home/End, Enter folds, double-click resets). ≥1280px: a column that pushes the question;
 * 768–1279px: a card floating over the page; phones: a sheet along the bottom. Width stays on the device.
 */
export function CalculatorDock({ id, onClose, floating = false }: { id: string; onClose: () => void; floating?: boolean }) {
  // Mounted only after a click, so reading localStorage while rendering never meets the server render.
  // A width saved on a bigger screen is clamped here, and CSS clamps again when the window shrinks.
  const [width, setWidth] = useState(() => {
    let saved = DEFAULT;
    try {
      saved = Number(localStorage.getItem(WIDTH_KEY)) || DEFAULT;
    } catch {
      // Not stored: default width.
    }
    const room = !floating && window.matchMedia("(min-width: 1280px)").matches ? window.innerWidth - KEEP : window.innerWidth - 32;
    return Math.round(Math.min(MAX, Math.max(MIN, Math.min(saved, room))));
  });
  const drag = useRef<{ x: number; w: number } | null>(null);
  const aside = useRef<HTMLElement>(null);

  const max = () => {
    const win = aside.current?.ownerDocument.defaultView ?? window;
    const docked = !floating && win.matchMedia("(min-width: 1280px)").matches;
    return Math.max(MIN, Math.min(MAX, win.innerWidth - (docked ? KEEP : 32)));
  };
  const clamp = (w: number) => Math.round(Math.min(max(), Math.max(MIN, w)));
  const commit = (w: number) => {
    const next = clamp(w);
    setWidth(next);
    try {
      localStorage.setItem(WIDTH_KEY, String(next));
    } catch {
      // Not remembered, still resized.
    }
  };

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { x: e.clientX, w: width };
  };
  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    if (drag.current) setWidth(clamp(drag.current.w + (drag.current.x - e.clientX)));
  };
  const onPointerUp = () => {
    if (!drag.current) return;
    drag.current = null;
    commit(width);
  };
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const moves: Record<string, () => number> = { ArrowLeft: () => width + STEP, ArrowRight: () => width - STEP, Home: () => MIN, End: () => MAX };
    if (e.key === "Enter") {
      e.preventDefault();
      onClose();
      return;
    }
    const move = moves[e.key];
    if (!move) return;
    e.preventDefault();
    e.stopPropagation();
    commit(move());
  };

  return (
    <aside
      ref={aside}
      id={id}
      aria-label="Calculator"
      data-calc
      style={{ ["--calc-w" as string]: `${width}px` }}
      className={`fixed inset-x-0 bottom-0 z-40 flex max-h-[75vh] rounded-t-2xl border border-line bg-surface shadow-lg md:inset-x-auto md:w-[clamp(20rem,var(--calc-w),min(32.5rem,100vw_-_2rem))] md:rounded-2xl ${
        // Floating on a website page: under the navbar, left of the WhatsApp button. In a mock: above its bottom bar.
        floating ? "md:top-20 md:right-24 md:bottom-auto md:max-h-[calc(100vh-6rem)]" : "md:right-4 md:bottom-24 md:max-h-[calc(100vh-12rem)] xl:sticky xl:top-24 xl:right-auto xl:bottom-auto xl:z-auto xl:max-h-[calc(100vh-11rem)] xl:w-[clamp(20rem,var(--calc-w),min(32.5rem,100vw_-_53rem))] xl:self-start xl:shadow-none"
      }`}
    >
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label="Resize calculator"
        aria-controls={id}
        aria-valuemin={MIN}
        aria-valuemax={MAX}
        aria-valuenow={width}
        tabIndex={0}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onDoubleClick={() => commit(DEFAULT)}
        onKeyDown={onKeyDown}
        className="group hidden w-3 shrink-0 cursor-col-resize touch-none items-center justify-center rounded-l-2xl border-r border-line text-muted hover:border-quant hover:text-ink focus-visible:border-quant focus-visible:outline-2 focus-visible:outline-quant md:flex"
      >
        <GripVertical aria-hidden strokeWidth={1.5} className="size-4 shrink-0" />
      </div>
      <div className="min-w-0 flex-1 overflow-y-auto overscroll-contain p-3">
        <FinancialCalculator mode="panel" onClose={onClose} autoFocus />
      </div>
    </aside>
  );
}
