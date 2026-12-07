import type { CalcView } from "../types";

/** The LCD: indicators, the variable label, the value, the TVM registers, and an error's reason. */
export function CalcDisplay({ view, registers = true }: { view: CalcView; registers?: boolean }) {
  const { flags } = view;
  const indicators = [
    flags.second && "2nd",
    flags.inv && "INV",
    flags.compute && "COMPUTE",
    flags.enter && "ENTER",
    flags.set && "SET",
    (flags.up || flags.down) && "↑↓",
    flags.del && "DEL",
    flags.ins && "INS",
    flags.bgn && "BGN",
    flags.rad && "RAD",
    view.py !== 1 && `P/Y ${view.py}`,
    view.aos && "AOS",
  ].filter(Boolean) as string[];

  return (
    <div className="rounded-xl border border-line bg-canvas px-4 py-3">
      <div className="flex h-4 gap-2 text-xs font-semibold text-muted" aria-label="Indicators">
        {indicators.map((i) => (
          <span key={i} className={i === "2nd" || i === "BGN" ? "text-ink" : undefined}>
            {i}
          </span>
        ))}
      </div>
      <div className="mt-1 flex items-baseline gap-2" aria-hidden>
        <span className="min-w-0 shrink-0 text-lg font-semibold text-muted">
          {view.label}
          {view.equals ? "=" : ""}
        </span>
        <span className={`ml-auto truncate text-right text-3xl font-bold tabular-nums ${view.error ? "text-red-300" : "text-ink"}`}>{view.value}</span>
        <span className="w-3 text-lg font-semibold text-muted">{view.computed ? "*" : ""}</span>
      </div>
      <p role="status" className="min-h-0 text-sm text-red-300 empty:hidden">
        {view.error ? view.error.reason : ""}
      </p>
      <span className="sr-only" aria-live="polite">
        {view.error ? "" : `${view.label} ${view.value}`}
      </span>
      {registers && (
        <dl aria-label="Values" className="mt-2 grid max-h-28 grid-cols-5 gap-1 overflow-y-auto border-t border-line pt-2 text-xs tabular-nums">
          {view.registers.map((r) => (
            <div key={r.key} aria-current={r.current || undefined} className={`min-w-0 rounded px-1 ${r.current ? "bg-surface-raised ring-1 ring-gold" : ""}`}>
              <dt className={`truncate font-semibold ${r.current ? "text-gold" : "text-muted"}`}>{r.label}</dt>
              <dd className="truncate text-ink" title={r.value}>
                {r.value}
              </dd>
            </div>
          ))}
        </dl>
      )}
    </div>
  );
}
