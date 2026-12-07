import { Keypad, type KeyDef } from "../services/Keypad";

/**
 * The 9 × 5 key grid in the BA II Plus positions. Rows are split in half-rows so the operator column
 * (÷ × − + =) sits half a key lower, as on the device. With 2ND on, the second labels light up.
 */
export function CalcKeypad({ onKey, second, compact = false }: { onKey: (id: string) => void; second: boolean; compact?: boolean }) {
  const cells = Keypad.ROWS.flatMap((row, r) =>
    row.map((key, c) => (key ? { key, row: r, col: c, start: key.operator ? 2 * r + 2 : 2 * r + 1 } : null)).filter((x) => x !== null),
  );
  return (
    <div
      // --calc-cell is a key plus its 16px second-function label; touch screens get 44px keys (brand §9).
      className={`grid grid-cols-5 gap-x-2 select-none ${compact ? "[--calc-cell:2.75rem]" : "[--calc-cell:3.5rem]"} pointer-coarse:[--calc-cell:3.75rem]`}
      style={{ gridTemplateRows: "repeat(18, calc(var(--calc-cell) / 2))" }}
    >
      {cells.map(({ key, col, start }) => (
        <KeyCell key={key.id} def={key} second={second} onKey={onKey} style={{ gridColumn: col + 1, gridRow: `${start} / span 2` }} />
      ))}
    </div>
  );
}

function KeyCell({ def, second, onKey, style }: { def: KeyDef; second: boolean; onKey: (id: string) => void; style: React.CSSProperties }) {
  const inert = def.second ? Keypad.INERT.has(def.second.id) : false;
  const title = [second && def.second ? def.second.label : def.label, def.kbd && `key ${def.kbd}`].filter(Boolean).join(" · ");
  return (
    <div className="flex min-w-0 flex-col" style={style}>
      <span className={`h-4 truncate text-center text-[11px] leading-4 font-semibold ${second && def.second && !inert ? "text-ink" : "text-muted"} ${inert ? "opacity-50" : ""}`}>
        {def.second?.label ?? ""}
      </span>
      <button
        type="button"
        title={title}
        aria-label={second && def.second && !inert ? def.second.label : def.label}
        onClick={() => onKey(def.id)}
        className={`min-h-0 flex-1 rounded-lg border text-sm font-semibold tabular-nums transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-quant active:translate-y-px ${
          def.id === "2nd" && second
            ? "border-quant bg-surface-raised text-ink"
            : /^[0-9]$|^dot$|^neg$/.test(def.id)
              ? "border-line bg-surface-raised text-ink hover:border-quant/60"
              : "border-line bg-surface text-ink hover:border-quant/60"
        }`}
      >
        {def.label}
      </button>
    </div>
  );
}
