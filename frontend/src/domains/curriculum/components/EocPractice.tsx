"use client";

import { Check, ChevronLeft, ChevronRight, X } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { type ReactNode, useState } from "react";

import { saveEocSet } from "../actions/eoc";

type Letter = "A" | "B" | "C";
const LETTERS: Letter[] = ["A", "B", "C"];

export type EocQuestionView = {
  id: string;
  stem: ReactNode;
  options: ReactNode[];
  correct: Letter;
  why: (ReactNode | null)[];
  explanation: ReactNode | null;
};
export type EocSetView = {
  name: string;
  vignette: ReactNode;
  questions: EocQuestionView[];
  last: { score: number; total: number } | null;
};

const BUTTON =
  "inline-flex h-10 cursor-pointer items-center justify-center gap-1.5 rounded-md px-4 text-sm font-semibold disabled:cursor-default disabled:opacity-40";
const SOLID = `${BUTTON} bg-quant text-canvas hover:bg-quant-bright`;
const QUIET = `${BUTTON} border border-line text-ink hover:bg-ink/5`;

function Question({
  n,
  q,
  picked,
  checked,
  onPick,
  onCheck,
}: {
  n: number;
  q: EocQuestionView;
  picked: Letter | undefined;
  checked: boolean;
  onPick: (l: Letter) => void;
  onCheck: () => void;
}) {
  return (
    <li className="space-y-4 border-t border-line pt-8">
      <div className="flex gap-3">
        <span className="font-semibold tabular-nums">{n}.</span>
        <div className="min-w-0 flex-1">{q.stem}</div>
      </div>
      <div
        role="radiogroup"
        aria-label={`Question ${n}`}
        className="grid gap-2"
      >
        {q.options.map((o, i) => {
          const l = LETTERS[i];
          const right = checked && l === q.correct;
          const wrong = checked && l === picked && l !== q.correct;
          return (
            <div key={l}>
              <button
                type="button"
                role="radio"
                aria-checked={picked === l}
                disabled={checked}
                onClick={() => onPick(l)}
                className={`flex w-full items-start gap-3 rounded-lg border px-4 py-3 text-left disabled:cursor-default ${
                  right
                    ? "border-emerald-300 bg-emerald-300/10"
                    : wrong
                      ? "border-red-300 bg-red-300/10"
                      : picked === l
                        ? "border-ink bg-ink/5"
                        : "border-line hover:bg-ink/5"
                }`}
              >
                <span className="font-semibold">{l}</span>
                <span className="min-w-0 flex-1">{o}</span>
                {right && (
                  <Check
                    aria-label="Correct"
                    strokeWidth={2.25}
                    className="mt-1 size-4 shrink-0 text-emerald-300"
                  />
                )}
                {wrong && (
                  <X
                    aria-label="Your answer"
                    strokeWidth={2.25}
                    className="mt-1 size-4 shrink-0 text-red-300"
                  />
                )}
              </button>
              {checked && q.why[i] && (
                <div className="mt-1.5 ml-9 text-[0.9em] text-muted">
                  {q.why[i]}
                </div>
              )}
            </div>
          );
        })}
      </div>
      {checked ? (
        q.explanation && (
          <div className="rounded-r-lg border-l-[3px] border-(--reading-rule) bg-(--reading-callout) px-4 py-3">
            {q.explanation}
          </div>
        )
      ) : (
        <button
          type="button"
          disabled={!picked}
          onClick={onCheck}
          className={SOLID}
        >
          Check
        </button>
      )}
    </li>
  );
}

/**
 * A reading's end-of-chapter practice on the notes sheet: pick a case, answer, Check each question (answer and the why of every
 * option open at once). No clock. When the last question is checked the case is saved once (saveEocSet) and its score shows.
 */
export function EocPractice({
  readingId,
  sets,
}: {
  readingId: string;
  sets: EocSetView[];
}) {
  // The open case lives in the URL (?case=2) so Back, reload and a bookmark keep it; pushState changes it without a server round trip.
  const n = Number(useSearchParams().get("case"));
  const open = Number.isInteger(n) && n >= 1 && n <= sets.length ? n - 1 : null;
  const go = (i: number | null) => {
    const url = `?part=practice${i === null ? "" : `&case=${i + 1}`}`;
    if (i === open) window.history.replaceState(null, "", url);
    else window.history.pushState(null, "", url);
  };
  const [picks, setPicks] = useState<Record<string, Letter>>({});
  const [checked, setChecked] = useState<Record<string, boolean>>({});
  const [last, setLast] = useState(() => sets.map((s) => s.last));
  const [saving, setSaving] = useState<"idle" | "saving" | "failed">("idle");

  const start = (i: number) => {
    const ids = new Set(sets[i].questions.map((q) => q.id));
    setPicks((p) =>
      Object.fromEntries(Object.entries(p).filter(([id]) => !ids.has(id))),
    );
    setChecked((c) =>
      Object.fromEntries(Object.entries(c).filter(([id]) => !ids.has(id))),
    );
    setSaving("idle");
    go(i);
    window.scrollTo({ top: 0 });
  };

  if (open === null)
    return (
      <ul className="mt-8 grid gap-2">
        {sets.map((s, i) => (
          <li key={s.name}>
            <button
              type="button"
              onClick={() => start(i)}
              className="group flex w-full cursor-pointer items-center gap-4 rounded-xl border border-line px-4 py-4 text-left hover:border-muted"
            >
              <span className="w-6 shrink-0 text-muted tabular-nums">
                {i + 1}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block font-semibold">{s.name}</span>
                <span className="block text-sm text-muted">
                  {s.questions.length} questions
                </span>
              </span>
              {last[i] && (
                <span className="text-sm tabular-nums">
                  {last[i].score}/{last[i].total}
                </span>
              )}
              <ChevronRight
                aria-hidden
                strokeWidth={1.75}
                className="size-5 shrink-0 text-muted transition-transform group-hover:translate-x-0.5"
              />
            </button>
          </li>
        ))}
      </ul>
    );

  const set = sets[open];
  const done = set.questions.every((q) => checked[q.id]);
  const score = set.questions.filter((q) => picks[q.id] === q.correct).length;
  const save = async (now: Record<string, boolean>) => {
    if (!set.questions.every((q) => now[q.id])) return;
    setSaving("saving");
    const r = await saveEocSet({ readingId, name: set.name, picks });
    if (!r.ok) return setSaving("failed");
    setSaving("idle");
    setLast((l) =>
      l.map((x, i) => (i === open ? { score: r.score, total: r.total } : x)),
    );
  };

  return (
    <div className="mt-8">
      <button
        type="button"
        onClick={() => go(null)}
        className="inline-flex cursor-pointer items-center gap-1 text-sm text-muted hover:text-ink"
      >
        <ChevronLeft aria-hidden strokeWidth={1.75} className="size-4" />
        All cases
      </button>
      <h2 className="mt-4 text-[1.3em] font-semibold text-(--reading-heading)">
        Case {open + 1} · {set.name}
      </h2>
      <div className="mt-5">{set.vignette}</div>
      <ol className="mt-10 space-y-8">
        {set.questions.map((q, i) => (
          <Question
            key={q.id}
            n={i + 1}
            q={q}
            picked={picks[q.id]}
            checked={!!checked[q.id]}
            onPick={(l) => setPicks((p) => ({ ...p, [q.id]: l }))}
            onCheck={() => {
              const now = { ...checked, [q.id]: true };
              setChecked(now);
              void save(now);
            }}
          />
        ))}
      </ol>
      {done && (
        <div className="mt-10 flex flex-wrap items-center gap-3 border-t border-line pt-6">
          <p
            className="mr-auto text-lg font-semibold tabular-nums"
            aria-live="polite"
          >
            {score} of {set.questions.length} correct
            {saving === "saving" && (
              <span className="ml-2 text-sm font-normal text-muted">
                Saving…
              </span>
            )}
            {saving === "failed" && (
              <span className="ml-2 text-sm font-normal text-red-300">
                Not saved
              </span>
            )}
          </p>
          {saving === "failed" && (
            <button
              type="button"
              onClick={() => void save(checked)}
              className={QUIET}
            >
              Save again
            </button>
          )}
          <button type="button" onClick={() => start(open)} className={QUIET}>
            Try again
          </button>
          {open + 1 < sets.length && (
            <button
              type="button"
              onClick={() => start(open + 1)}
              className={SOLID}
            >
              Next case
              <ChevronRight aria-hidden strokeWidth={2} className="size-4" />
            </button>
          )}
        </div>
      )}
    </div>
  );
}
