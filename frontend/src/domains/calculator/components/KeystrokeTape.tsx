"use client";

import { Check, Copy, Play, Trash2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { Keypad } from "../services/Keypad";
import type { TapeLine } from "../types";

/** The keys pressed, as keycaps, each calculation closed by its answer. Newest at the bottom. */
export function KeystrokeTape({ lines, text, onClear, onExample }: { lines: TapeLine[]; text: string; onClear: () => void; onExample?: (keys: string) => void }) {
  const list = useRef<HTMLOListElement>(null);
  const [copied, setCopied] = useState(false);

  const lastLength = lines.at(-1)?.tokens.length;
  useEffect(() => {
    if (list.current) list.current.scrollTop = list.current.scrollHeight;
  }, [lines.length, lastLength]);

  const copy = async (e: React.MouseEvent<HTMLButtonElement>) => {
    const win = e.currentTarget.ownerDocument.defaultView ?? window;
    try {
      await win.navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // Clipboard refused (no focus or permission): the steps stay on screen to copy by hand.
    }
  };

  return (
    <section aria-label="Keystrokes" className="flex min-h-0 flex-1 flex-col rounded-xl border border-line bg-canvas">
      <header className="flex items-center gap-2 border-b border-line px-3 py-2">
        <h2 className="text-sm font-semibold">Keystrokes</h2>
        <button type="button" onClick={copy} disabled={!lines.length} className="ml-auto inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-semibold text-muted hover:text-ink disabled:opacity-50">
          {copied ? <Check aria-hidden className="size-3.5" /> : <Copy aria-hidden className="size-3.5" />}
          {copied ? "Copied" : "Copy steps"}
        </button>
        <button type="button" onClick={onClear} disabled={!lines.length} title="Clear (Delete key)" className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-semibold text-muted hover:text-ink disabled:opacity-50">
          <Trash2 aria-hidden className="size-3.5" />
          Clear
        </button>
      </header>
      {!lines.length && onExample && (
        <div className="flex flex-1 flex-col items-center justify-center gap-3 px-3 py-8 text-center">
          <h3 className="text-sm font-semibold text-muted">Try an example</h3>
          <div className="flex flex-wrap justify-center gap-2">
            {Keypad.EXAMPLES.map((ex) => (
              <button
                key={ex.label}
                type="button"
                onClick={() => onExample(ex.keys)}
                className="inline-flex items-center gap-1.5 rounded-full border border-line px-3 py-1.5 text-sm font-semibold text-ink transition-colors hover:bg-ink/5 focus-visible:outline-2 focus-visible:outline-quant"
              >
                <Play aria-hidden className="size-3.5" />
                {ex.label}
              </button>
            ))}
          </div>
          <p className="text-xs text-muted pointer-coarse:hidden">Keyboard: 0–9, + − * /, Enter, Esc, ↑ ↓</p>
        </div>
      )}
      <ol ref={list} className={`min-h-24 flex-1 overflow-y-auto px-3 py-2 text-sm ${!lines.length && onExample ? "hidden" : ""}`}>
        {lines.map((line, i) => (
          <li key={i} className="flex flex-wrap items-center gap-1 border-b-2 border-line py-2 last:border-0">
            <span className="w-7 shrink-0 text-xs font-semibold text-muted tabular-nums">{i + 1}.</span>
            {/* Keys wrap inside their own column, so a long line stays clear of the step number. */}
            <span className="flex min-w-0 flex-1 flex-wrap items-center gap-1">
              {line.tokens.map((t, j) =>
                t.key ? (
                  <kbd key={j} className="rounded border border-line bg-surface-raised px-1.5 py-0.5 font-sans text-xs font-semibold text-ink">
                    {t.text}
                  </kbd>
                ) : (
                  <span key={j} className="tabular-nums text-ink">
                    {t.text}
                  </span>
                ),
              )}
            </span>
            {line.result !== undefined && (
              // The answer on its own row under the keys, right-aligned, a hairline between them; 2px rules part the calculations.
              <span className={`mt-1 ml-8 basis-[calc(100%-2rem)] border-t border-line/60 pt-1 text-right font-bold tabular-nums ${line.result.startsWith("Error") ? "text-red-300" : "text-ink"}`}>
                {line.result.includes("=") ? line.result : `= ${line.result}`}
              </span>
            )}
          </li>
        ))}
      </ol>
    </section>
  );
}
