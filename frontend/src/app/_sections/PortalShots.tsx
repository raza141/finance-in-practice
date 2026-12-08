import { CalendarDays, ChartLine, Check, ChevronRight, Flag, GraduationCap, GripVertical, ListOrdered, type LucideIcon, Maximize2, Minus, Moon, Pause, PictureInPicture2, Plus, Square, Sun, X } from "lucide-react";

/** Small drawings of the real screens, with sample numbers: decoration, so hidden from screen readers. */
const SHOT = "flex min-h-52 flex-col justify-center overflow-hidden border-b border-line bg-canvas p-5 text-[13px] sm:text-sm";

const PALETTE = Array.from({ length: 20 }, (_, i) => i + 1);
const FLAGGED = new Set([4, 9]);
const TOPICS: [string, number][] = [
  ["Ethics", 80],
  ["Fixed Income", 45],
  ["FSA", 72],
  ["Equity", 75],
  ["Derivatives", 50],
];

/** The mock exam screen. */
export function MockShot() {
  return (
    <div aria-hidden className={SHOT}>
      <div className="flex items-center justify-between text-muted">
        <span>Question 14 of 90</span>
        <span className="font-mono text-sm font-semibold text-ink">1:23:45</span>
        <span className="inline-flex items-center gap-1 rounded-md border border-line px-2 py-0.5">
          <Pause aria-hidden className="size-3" /> Pause
        </span>
      </div>
      <div className="mt-3 grid grid-cols-10 gap-1">
        {PALETTE.map((n) => (
          <span
            key={n}
            className={`grid aspect-square place-items-center rounded border font-mono text-[11px] ${
              n === 14
                ? "border-quant text-ink"
                : FLAGGED.has(n)
                  ? "border-gold bg-surface-raised text-gold"
                  : n < 14
                    ? "border-emerald-400/70 bg-emerald-400/20 text-emerald-200"
                    : "border-line bg-surface text-muted"
            }`}
          >
            {n}
          </span>
        ))}
      </div>
      <p className="mt-3 text-ink/90">A bond&rsquo;s price rises from 98.40 to 99.10 when its yield falls 10 bp. Its modified duration is closest to:</p>
      <div className="mt-2 flex gap-2">
        <span className="rounded-md border border-line px-2 py-1 text-muted line-through opacity-50">A. 5.1</span>
        <span className="rounded-md border border-quant bg-quant/10 px-2 py-1">B. 7.1</span>
        <span className="rounded-md border border-line px-2 py-1 text-muted">C. 8.9</span>
      </div>
      <div className="mt-3 rounded-lg border border-line bg-surface p-2.5">
        <p className="text-xs text-muted">Scratchpad</p>
        <p className="mt-1 tabular-nums text-ink/90">ΔP / P = 0.70 / 98.40 = 0.71%</p>
        <p className="tabular-nums text-ink/90">0.71% ÷ 0.10% ≈ 7.1</p>
      </div>
      <div className="mt-4 flex items-center justify-between border-t border-line pt-3">
        <span className="inline-flex items-center gap-1 rounded-md border border-line px-2 py-1 text-muted">
          <Flag aria-hidden className="size-3" /> Flag
        </span>
        <span className="flex gap-1.5">
          <span className="rounded-md border border-line px-2.5 py-1 text-muted">Previous</span>
          <span className="rounded-md bg-quant px-2.5 py-1 font-semibold text-canvas">Next</span>
        </span>
      </div>
    </div>
  );
}

export function TopicShot() {
  return (
    <div aria-hidden className={SHOT}>
      <p className="flex items-baseline gap-2">
        <span className="font-mono text-2xl font-semibold">68%</span>
        <span className="text-muted">Mock 3 · 61 / 90</span>
      </p>
      <div className="mt-2 grid gap-2">
        {TOPICS.map(([name, pct]) => (
          <div key={name} className="grid grid-cols-[6.5rem_1fr_2.5rem] items-center gap-2">
            <span>{name}</span>
            <span className="h-2 overflow-hidden rounded bg-surface-raised">
              <span className={`block h-full rounded ${pct < 60 ? "bg-gold" : "bg-quant"}`} style={{ width: `${pct}%` }} />
            </span>
            <span className="text-right font-mono">{pct}%</span>
          </div>
        ))}
      </div>
      <div className="mt-4 flex items-center gap-2.5 rounded-xl border border-dashed border-gold/70 p-2.5">
        <CalendarDays aria-hidden className="size-4 shrink-0 text-gold" />
        <span className="min-w-0">
          <span className="block font-semibold">Next session: Fixed Income</span>
          <span className="block text-xs text-muted">Your weakest topic, Thursday 19:00</span>
        </span>
      </div>
    </div>
  );
}

export function PortalShot() {
  const rows: [LucideIcon, string, string, boolean][] = [
    [CalendarDays, "Fixed Income: yield measures", "Study plan · by Thu 12 Nov", false],
    [GraduationCap, "Ethics problem set 2", "Missing · CFA Level I", true],
    [ChartLine, "Latest mock · 68%", "+13 pts since your first", false],
  ];
  return (
    <div aria-hidden className={SHOT}>
      <p className="font-serif text-base italic">Good evening, Sara</p>
      <div className="mt-2 flex items-center gap-3 rounded-xl border border-line bg-surface p-2.5">
        <span className="grid w-9 shrink-0 overflow-hidden rounded-lg border border-line text-center">
          <span className="bg-surface-raised font-mono text-[10px] font-semibold text-quant">NOV</span>
          <span className="text-sm font-semibold">12</span>
        </span>
        <span className="min-w-0 flex-1">
          <span className="block font-semibold">Thursday, 19:00–20:00</span>
          <span className="block text-muted">CFA® Level I · Online · Zoom</span>
        </span>
        <span className="rounded-md bg-quant px-2 py-1 font-mono text-xs font-semibold text-canvas">Join</span>
      </div>
      <div className="mt-2 grid">
        {rows.map(([Icon, title, detail, urgent]) => (
          <div key={title} className="flex items-center gap-2.5 px-1 py-1.5">
            <span
              className={`grid size-6 shrink-0 place-items-center rounded-md ${urgent ? "border border-dashed border-gold text-gold" : "bg-surface-raised text-quant"}`}
            >
              <Icon className="size-3.5" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate">{title}</span>
              <span className="block truncate text-xs text-muted">{detail}</span>
            </span>
            <ChevronRight className="size-3 text-muted" />
          </div>
        ))}
      </div>
    </div>
  );
}

/** The study plan: this week's items around the exam date. Overdue is dashed gold, done is ticked and dimmed (docs/brand.md §3). */
export function PlanShot() {
  const items: [string, string, string, "done" | "overdue" | "next"][] = [
    ["Mon", "Fixed Income: reading 2", "Yield measures", "done"],
    ["Tue", "Ethics: problem set 2", "Was due Sunday", "overdue"],
    ["Thu", "Live session", "19:00, Zoom", "next"],
    ["Sat", "Mock 3", "Full mock, 2 sessions", "next"],
  ];
  return (
    <div aria-hidden className={SHOT}>
      <div className="flex items-baseline justify-between">
        <span className="font-serif text-lg font-semibold">Your study plan</span>
        <span className="tabular-nums text-muted">
          Exam in <span className="font-semibold text-gold">72 days</span>
        </span>
      </div>
      <div className="mt-2 h-1.5 overflow-hidden rounded bg-surface-raised">
        <span className="block h-full w-[38%] rounded bg-quant" />
      </div>
      <p className="mt-1 text-muted">4 of 10 topics done</p>
      <div className="mt-3 grid divide-y divide-line rounded-xl border border-line bg-surface">
        {items.map(([day, title, detail, state]) => (
          <div key={title} className={`flex items-center gap-2.5 px-2.5 py-2 ${state === "done" ? "opacity-50" : ""}`}>
            <span className="w-7 shrink-0 text-muted">{day}</span>
            <span
              className={`grid size-5 shrink-0 place-items-center rounded-full ${state === "done" ? "bg-surface-raised text-quant" : state === "overdue" ? "border border-dashed border-gold" : "border border-line"}`}
            >
              {state === "done" && <Check className="size-3" />}
            </span>
            <span className="min-w-0 flex-1">
              <span className={`block truncate ${state === "done" ? "line-through" : ""}`}>{title}</span>
              <span className={`block truncate text-xs ${state === "overdue" ? "text-gold" : "text-muted"}`}>{detail}</span>
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

/** Booking a session: pick a day, then a time. */
export function BookingShot() {
  const days: [string, string, boolean][] = [
    ["Mon", "9", true],
    ["Tue", "10", false],
    ["Wed", "11", true],
    ["Thu", "12", true],
    ["Fri", "13", false],
    ["Sat", "14", true],
    ["Sun", "15", true],
  ];
  const times: [string, boolean][] = [
    ["17:00 – 18:00", false],
    ["18:00 – 19:00", true],
    ["19:00 – 20:00", false],
  ];
  return (
    <div aria-hidden className={SHOT}>
      <div className="flex items-baseline justify-between">
        <span className="font-serif text-lg font-semibold">Book a session</span>
        <span className="text-muted">CFA® Level I · 6 h left</span>
      </div>
      <div className="mt-3 grid grid-cols-7 gap-1 text-center tabular-nums">
        {days.map(([d, n, open]) => (
          <span
            key={n}
            className={`grid gap-0.5 rounded-md border py-1 ${n === "12" ? "border-quant bg-surface-raised text-ink" : open ? "border-line text-ink" : "border-line/50 text-muted/50"}`}
          >
            <span className="text-[11px] text-muted">{d}</span>
            {n}
          </span>
        ))}
      </div>
      <p className="mt-3 text-muted">Thu 12 Nov · open times</p>
      <div className="mt-1.5 grid gap-1.5">
        {times.map(([t, picked]) => (
          <span
            key={t}
            className={`flex items-center justify-between rounded-md border px-2.5 py-1.5 tabular-nums ${picked ? "border-gold bg-surface-raised text-ink" : "border-line text-ink/85"}`}
          >
            {t}
            <span className={picked ? "text-gold" : "text-muted"}>{picked ? "Selected" : "Open"}</span>
          </span>
        ))}
      </div>
      <div className="mt-3 flex justify-end">
        <span className="rounded-md bg-gold px-3 py-1.5 font-semibold text-canvas">Request session</span>
      </div>
    </div>
  );
}

/** The mistakes notebook: every question missed or flagged, ready to retake. */
export function MistakesShot() {
  const rows: [string, string, "Wrong" | "Flagged"][] = [
    ["Fixed Income", "Modified duration from a price change", "Wrong"],
    ["Ethics", "Standard III(B): fair dealing", "Flagged"],
    ["FSA", "Inventory under FIFO vs LIFO", "Wrong"],
    ["Derivatives", "Forward on a dividend-paying stock", "Wrong"],
  ];
  return (
    <div aria-hidden className={SHOT}>
      <div className="flex items-baseline justify-between">
        <span className="font-serif text-lg font-semibold">Mistakes notebook</span>
        <span className="tabular-nums text-muted">14 questions</span>
      </div>
      <div className="mt-2 flex gap-1.5">
        <span className="rounded-full border border-ink/60 bg-surface-raised px-2.5 py-0.5">All 14</span>
        <span className="rounded-full border border-line px-2.5 py-0.5 text-muted">Wrong 9</span>
        <span className="rounded-full border border-line px-2.5 py-0.5 text-muted">Flagged 5</span>
      </div>
      <div className="mt-3 grid divide-y divide-line rounded-xl border border-line bg-surface">
        {rows.map(([topic, title, kind]) => (
          <div key={title} className="flex items-center gap-2.5 px-2.5 py-2">
            <span className={`grid size-5 shrink-0 place-items-center rounded-md ${kind === "Flagged" ? "text-gold" : "bg-surface-raised text-red-300"}`}>
              {kind === "Flagged" ? <Flag className="size-3" /> : <X className="size-3" />}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate">{title}</span>
              <span className="block truncate text-xs text-muted">{topic}</span>
            </span>
          </div>
        ))}
      </div>
      <div className="mt-3 flex justify-end">
        <span className="rounded-md bg-quant px-3 py-1.5 font-semibold text-canvas">Retake 14 questions</span>
      </div>
    </div>
  );
}

/** The study timer: a running session against today's goal (2 h logged earlier, 1 h 25 min now, of 5 h). */
export function TimerShot() {
  return (
    <div aria-hidden className={SHOT}>
      <div className="flex items-baseline justify-between">
        <span className="font-serif text-lg font-semibold">Study timer</span>
        <span className="text-quant">Studying</span>
      </div>
      <p className="mt-1 text-muted">Fixed Income · Questions</p>
      <p className="mt-5 text-center text-5xl font-semibold tabular-nums">1:24:37</p>
      <div className="mt-4 flex items-center justify-between">
        <span className="text-muted">Session goal</span>
        <span className="flex items-center gap-2 tabular-nums">
          <span className="grid size-6 place-items-center rounded-md border border-line">
            <Minus className="size-3" />
          </span>
          2 h
          <span className="grid size-6 place-items-center rounded-md border border-line">
            <Plus className="size-3" />
          </span>
        </span>
      </div>
      <div className="relative mt-3 h-2.5 overflow-hidden rounded-full bg-line">
        <span className="absolute inset-y-0 left-0 w-[40%] bg-ink/35" />
        <span className="absolute inset-y-0 left-[40%] w-[28%] bg-quant" />
      </div>
      <p className="mt-1.5 flex justify-between tabular-nums text-muted">
        <span>3 h 25 min today (2 h logged earlier)</span>
        <span>35 min to go</span>
      </p>
      <div className="mt-5 flex justify-center gap-1.5">
        <span className="flex items-center gap-1 rounded-md border border-line px-2.5 py-1.5">
          <Pause className="size-3" />
          Pause
        </span>
        <span className="flex items-center gap-1 rounded-md border border-line px-2.5 py-1.5">
          <Square className="size-3" />
          Finish
        </span>
        <span className="flex items-center gap-1 rounded-md border border-line px-2.5 py-1.5">
          <Maximize2 className="size-3" />
          Focus
        </span>
      </div>
    </div>
  );
}

const KEYS: [string, string][] = [
  ["QUIT", "CPT"],
  ["SET", "ENTER"],
  ["DEL", "↑"],
  ["INS", "↓"],
  ["", "ON|OFF"],
  ["", "2ND"],
  ["", "CF"],
  ["", "NPV"],
  ["", "IRR"],
  ["", "→"],
  ["xP/Y", "N"],
  ["P/Y", "I/Y"],
  ["AMORT", "PV"],
  ["BGN", "PMT"],
  ["CLR TVM", "FV"],
  ["eˣ", "LN"],
  ["DATA", "7"],
  ["STAT", "8"],
  ["BOND", "9"],
  ["nPr", "−"],
];

/**
 * The financial calculator as the panel looks: its toolbar (Light, Float), the CF worksheet with every value in view,
 * the numbered keystrokes, and the same calculator floating in light colours over them.
 */
export function CalculatorShot() {
  const values: [string, string][] = [
    ["CF0", "−7,000.00"],
    ["C01", "3,000.00"],
    ["F01", "1.00"],
    ["C02", "4,000.00"],
    ["F02", "1.00"],
    ["C03", "5,000.00"],
    ["F03", "4.00"],
  ];
  const lines: [string[], string][] = [
    [["CF", "2ND", "CLR WORK", "7000", "+|−", "ENTER", "↓", "3000", "ENTER", "…"], ""],
    [["NPV", "20", "ENTER", "↓", "CPT"], "NPV = 7,266.44"],
    [["IRR", "CPT"], "IRR = 52.71"],
  ];
  const cap = "rounded border border-line bg-surface-raised px-1 text-[11px] font-semibold";
  const tool = "inline-flex items-center gap-1 rounded-md border border-line px-2 py-1 text-[11px] font-semibold";
  return (
    <div aria-hidden className={`${SHOT} gap-3`}>
      <div className="flex items-center gap-2">
        <span className="font-serif font-semibold">FiP Financial Calculator</span>
        <span className="ml-auto inline-flex items-center gap-1 px-1 text-[11px] font-semibold text-muted max-sm:hidden">
          <ListOrdered className="size-3.5" />
          Keystrokes
        </span>
        <span className={`${tool} text-ink max-sm:ml-auto`}>
          <Sun className="size-3.5" />
          Light
        </span>
        <span className={`${tool} border-gold text-gold max-sm:hidden`}>
          <PictureInPicture2 className="size-3.5" />
          Float
        </span>
      </div>
      <div className="grid gap-3 sm:grid-cols-[55%_minmax(0,1fr)]">
        <div className="flex rounded-xl border border-line bg-surface">
          <span className="grid w-3 shrink-0 place-items-center border-r border-line text-muted">
            <GripVertical className="size-3.5" strokeWidth={1.5} />
          </span>
          <div className="min-w-0 flex-1 p-2.5">
            <div className="rounded-lg border border-line bg-canvas px-3 py-2">
              <span className="text-[11px] font-semibold text-muted">ENTER ↑↓ DEL INS</span>
              <div className="flex items-baseline justify-between">
                <span className="font-semibold text-muted">C03=</span>
                <span className="text-xl font-bold tabular-nums">5,000.00</span>
              </div>
              <div className="mt-1.5 grid grid-cols-4 gap-1 border-t border-line pt-1.5 text-[11px] tabular-nums">
                {values.map(([k, v]) => (
                  <span key={k} className={`min-w-0 rounded px-1 ${k === "C03" ? "bg-surface-raised ring-1 ring-gold" : ""}`}>
                    <span className={`block font-semibold ${k === "C03" ? "text-gold" : "text-muted"}`}>{k}</span>
                    <span className="block truncate">{v}</span>
                  </span>
                ))}
              </div>
            </div>
            <div className="mt-2 grid grid-cols-5 gap-x-1.5 gap-y-0.5 text-center text-[11px] font-semibold">
              {KEYS.map(([second, k], i) => (
                <span key={k} className={`grid ${i >= 15 ? "max-sm:hidden" : ""}`}>
                  <span className="h-3.5 text-[9px] leading-3.5 text-gold/80">{second}</span>
                  <span className={`rounded-md border border-line py-1.5 ${/^\d$/.test(k) ? "bg-surface-raised" : "bg-surface"} ${k === "2ND" ? "text-gold" : ""}`}>{k}</span>
                </span>
              ))}
            </div>
          </div>
        </div>
        <div className="hidden min-w-0 flex-col justify-between gap-3 sm:flex">
          <div className="rounded-xl border border-line bg-surface p-2.5">
            <span className="font-serif font-semibold">Keystrokes</span>
            <ol className="mt-1.5 grid gap-1.5">
              {lines.map(([keys, result], i) => (
                <li key={i} className="flex flex-wrap items-center gap-1 border-b-2 border-line pb-1.5 last:border-0">
                  <span className="w-4 text-[11px] text-muted tabular-nums">{i + 1}.</span>
                  {keys.map((k, j) => (/^[\d.]+$|^…$/.test(k) ? <span key={j} className="text-[11px] tabular-nums">{k}</span> : <span key={j} className={cap}>{k}</span>))}
                  {/* As the real tape: the answer on its own row, right-aligned under a hairline. */}
                  {result && <span className="ml-5 basis-[calc(100%-1.25rem)] border-t border-line/60 pt-0.5 text-right font-semibold tabular-nums">{result}</span>}
                </li>
              ))}
            </ol>
          </div>
          {/* Floated, in light colours: the calculator's own light palette (globals.css, [data-calc][data-theme="light"]). */}
          <div data-calc data-theme="light" className="ml-auto w-[85%] rounded-xl border border-line bg-surface p-2 text-ink shadow-lg">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold text-muted">
              <PictureInPicture2 className="size-3.5" />
              Floating window
              <Moon className="ml-auto size-3.5" />
              <X className="size-3.5" />
            </div>
            <div className="mt-1.5 rounded-lg border border-line bg-canvas px-2.5 py-1.5">
              <div className="flex items-baseline justify-between">
                <span className="font-semibold text-muted">IRR=</span>
                <span className="text-lg font-bold tabular-nums">52.71</span>
              </div>
            </div>
            <div className="mt-1.5 grid grid-cols-5 gap-1 text-center text-[11px] font-semibold">
              {["2ND", "CF", "NPV", "IRR", "→"].map((k) => (
                <span key={k} className={`rounded-md border border-line bg-surface-raised py-1 ${k === "2ND" ? "text-gold" : ""}`}>
                  {k}
                </span>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
