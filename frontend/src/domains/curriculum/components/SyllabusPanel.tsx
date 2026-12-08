"use client";

import { ChevronDown, MessageCircleQuestion, Play } from "lucide-react";
import { useMemo, useState } from "react";

import { readTimer, writeTimer } from "@/domains/accountability/components/StudyTimer";
import { StudyTimerClock } from "@/domains/accountability/services/StudyTimerClock";
import { usePortalTab } from "@/domains/students/components/StudentPortal";
import { BUTTON } from "@/domains/students/components/buttons";

import { saveLosMark } from "../actions/losProgress";
import { Curriculum } from "../services/Curriculum";
import { LosProgressContract } from "../services/LosProgressContract";
import type { Confidence, CurriculumData, Los, LosMark, Reading, WeightShare } from "../types";

type Mark = Pick<LosMark, "confidence" | "ask" | "note">;
type Filter = "all" | "calc" | "ask";

const CARD = "rounded-3xl border border-ink/10 bg-canvas/70 p-6 backdrop-blur-md sm:p-8";
/** Red, gold, emerald with their word (docs/brand.md §3: the study log's weak / building / strong). */
const CONFIDENCE: Record<Confidence, { label: string; on: string }> = {
  weak: { label: "Weak", on: "border-red-300 text-red-300" },
  building: { label: "Building", on: "border-gold text-gold" },
  strong: { label: "Strong", on: "border-emerald-300 text-emerald-300" },
};
const EMPTY: Mark = { confidence: null, ask: false, note: null };

/** Pre-fills the study timer with a reading (it opens on Plan). A session already running keeps going. */
function startReading(timer: { storageKey: string; target: number }, subject: string, readingId: string) {
  if (readTimer(timer.storageKey)) return;
  const topic = Curriculum.moduleOf(subject) ?? null;
  writeTimer(timer.storageKey, StudyTimerClock.start(Date.now(), timer.target, { kind: "reading", topic, readingId }));
}

export interface SyllabusProps {
  data: CurriculumData;
  marks: LosMark[];
  /** Minutes logged by reading number and by subject code (Curriculum.rollup). */
  minutes: { reading: Record<number, number>; subject: Record<string, number> };
  /** Marks can change: a live Level II goal, and not an admin viewing as the student. */
  canMark: boolean;
  /** The study timer on this device; null hides Start (no live goal, or view-as). */
  timer: { storageKey: string; target: number } | null;
}

/** The Level II syllabus under Plan: subject, reading, LOS, each LOS marked by the student. */
export function SyllabusPanel({ data, marks: initial, minutes, canMark, timer }: SyllabusProps) {
  const c = useMemo(() => new Curriculum(data), [data]);
  const [marks, setMarks] = useState<Record<string, Mark>>(() => Object.fromEntries(initial.map((m) => [m.losId, m])));
  const [filter, setFilter] = useState<Filter>("all");
  const [error, setError] = useState<string | null>(null);
  const go = usePortalTab();
  const shares = useMemo(() => Object.fromEntries(c.weightShares(minutes.subject).map((s) => [s.code, s])), [c, minutes.subject]);

  const all = c.readings.flatMap((r) => r.los);
  const shows = (los: Los) => (filter === "calc" ? Curriculum.isCalculation(los) : filter === "ask" ? !!marks[c.losId(los)]?.ask : true);
  const counts: Record<Filter, number> = {
    all: all.length,
    calc: all.filter(Curriculum.isCalculation).length,
    ask: all.filter((l) => marks[c.losId(l)]?.ask).length,
  };

  async function save(losId: string, next: Mark) {
    const before = marks[losId] ?? EMPTY;
    setMarks((m) => ({ ...m, [losId]: next }));
    setError(null);
    const result = await saveLosMark({ losId, ...next });
    if (!result.ok) {
      setMarks((m) => ({ ...m, [losId]: before }));
      setError(result.message ?? "Couldn't save. Refresh and try again.");
    }
  }

  function start(reading: Reading) {
    if (!timer) return;
    startReading(timer, reading.subject, c.readingId(reading));
    go("plan");
  }

  return (
    <section aria-labelledby="syllabus-heading" className={CARD}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="syllabus-heading" className="text-2xl font-normal italic">
          Syllabus
        </h2>
        <div role="group" aria-label="Show LOS" className="flex flex-wrap gap-1">
          {(
            [
              ["all", "All"],
              ["calc", "Calculations"],
              ["ask", "Ask in session"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              aria-pressed={filter === id}
              onClick={() => setFilter(id)}
              className={`rounded-lg px-3 py-1.5 text-xs transition-colors ${filter === id ? "bg-ink/10 font-semibold text-ink" : "text-muted hover:text-ink"}`}
            >
              {label} <span className="tabular-nums">({counts[id]})</span>
            </button>
          ))}
        </div>
      </div>
      {error && (
        <p role="alert" className="mt-3 text-sm text-red-300">
          {error}
        </p>
      )}

      <div className="mt-6 grid gap-8">
        {c.subjects.map((s) => {
          const readings = c.readingsOf(s.code).filter((r) => (r.todo ? filter === "all" : r.los.some(shows)));
          if (readings.length === 0) return null;
          return (
            <section key={s.code} aria-labelledby={`subject-${s.code}`}>
              <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 border-b border-line pb-2">
                <h3 id={`subject-${s.code}`} className="text-lg font-semibold">
                  {s.name}
                </h3>
                <SubjectFigures minutes={minutes.subject[s.code] ?? 0} weight={`${s.weightMin}–${s.weightMax}%`} share={shares[s.code]} />
              </div>
              <ul className="divide-y divide-line/60">
                {readings.map((r) => (
                  <li key={r.n}>
                    <ReadingRow
                      key={filter}
                      reading={r}
                      open={filter !== "all"}
                      minutes={minutes.reading[r.n] ?? 0}
                      strong={r.los.filter((l) => marks[c.losId(l)]?.confidence === "strong").length}
                      onStart={timer && canMark ? () => start(r) : null}
                    >
                      <ul className="grid gap-4 pb-4 pl-1">
                        {r.los.filter(shows).map((l) => (
                          <LosRow key={l.id} los={l} mark={marks[c.losId(l)] ?? EMPTY} canMark={canMark} onSave={(next) => save(c.losId(l), next)} />
                        ))}
                      </ul>
                    </ReadingRow>
                  </li>
                ))}
              </ul>
            </section>
          );
        })}
      </div>
    </section>
  );
}

function SubjectFigures({ minutes, weight, share }: { minutes: number; weight: string; share?: WeightShare }) {
  return (
    <p className="flex flex-wrap gap-x-3 text-sm text-muted tabular-nums">
      <span>{minutes ? StudyTimerClock.span(minutes) : "0 min"}</span>
      <span>{`Exam weight ${weight}`}</span>
      {share?.status && (
        <span className="font-semibold text-gold">{`${Math.round(share.percent)}% of your time · ${share.status === "under" ? "under" : "over"} its weight`}</span>
      )}
    </p>
  );
}

function ReadingRow({
  reading,
  open,
  minutes,
  strong,
  onStart,
  children,
}: {
  reading: Reading;
  open: boolean;
  minutes: number;
  strong: number;
  onStart: (() => void) | null;
  children: React.ReactNode;
}) {
  const head = (
    <span className="flex min-w-0 flex-1 items-baseline gap-3">
      <span className="w-8 shrink-0 text-sm text-muted tabular-nums">{reading.n}</span>
      <span className="min-w-0 text-ink">{reading.title}</span>
    </span>
  );
  // The 2027 Standards modules: no LOS until CFA Institute's outline is in. A plain row, nothing to open.
  if (reading.todo || reading.los.length === 0)
    return (
      <div className="flex items-baseline justify-between gap-3 py-3 text-sm">
        {head}
        <span className="shrink-0 text-muted">LOS not out yet</span>
      </div>
    );
  return (
    <details open={open} className="group">
      <summary className="flex cursor-pointer list-none items-center gap-3 py-3 text-sm [&::-webkit-details-marker]:hidden">
        <ChevronDown aria-hidden strokeWidth={1.75} className="size-4 shrink-0 text-muted transition-transform group-open:rotate-180" />
        {head}
        <span className="hidden shrink-0 text-muted tabular-nums sm:inline">{`${strong}/${reading.los.length} strong`}</span>
        <span className="w-20 shrink-0 text-right text-muted tabular-nums">{minutes ? StudyTimerClock.span(minutes) : ""}</span>
        {onStart && (
          <button
            type="button"
            onClick={(e) => {
              e.preventDefault();
              onStart();
            }}
            className={`${BUTTON} h-8`}
          >
            <Play aria-hidden strokeWidth={2} className="size-3.5" />
            Start
          </button>
        )}
      </summary>
      {children}
    </details>
  );
}

function LosRow({ los, mark, canMark, onSave }: { los: Los; mark: Mark; canMark: boolean; onSave: (next: Mark) => void }) {
  const [note, setNote] = useState(mark.note ?? "");
  const pill = (on: boolean, tone: string) =>
    `rounded-full border px-3 py-1 text-xs transition-colors disabled:cursor-default ${on ? `${tone} font-semibold` : "border-line text-muted enabled:hover:text-ink"}`;
  return (
    <li className="grid gap-2 sm:grid-cols-[3rem_1fr]">
      <span className="text-sm font-semibold text-muted tabular-nums">{los.id}</span>
      <div className="grid gap-2">
        <p className="text-sm text-ink">{los.text}</p>
        <div className="flex flex-wrap items-center gap-1.5">
          <div role="group" aria-label={`How sure are you of ${los.id}`} className="flex gap-1.5">
            {Curriculum.CONFIDENCES.map((c) => (
              <button
                key={c}
                type="button"
                disabled={!canMark}
                aria-pressed={mark.confidence === c}
                onClick={() => onSave({ ...mark, confidence: mark.confidence === c ? null : c })}
                className={pill(mark.confidence === c, CONFIDENCE[c].on)}
              >
                {CONFIDENCE[c].label}
              </button>
            ))}
          </div>
          <button
            type="button"
            disabled={!canMark}
            aria-pressed={mark.ask}
            onClick={() => onSave({ ...mark, ask: !mark.ask, note: mark.ask ? null : mark.note })}
            className={`inline-flex items-center gap-1.5 ${pill(mark.ask, "border-ink/60 text-ink")}`}
          >
            <MessageCircleQuestion aria-hidden strokeWidth={1.75} className="size-3.5" />
            Ask in session
          </button>
        </div>
        {mark.ask && (
          <input
            type="text"
            aria-label={`Note for your tutor on ${los.id}`}
            placeholder="Note for your tutor"
            maxLength={LosProgressContract.MAX_NOTE}
            disabled={!canMark}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            onBlur={() => note.trim() !== (mark.note ?? "") && onSave({ ...mark, note: note.trim() || null })}
            onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
            className="h-9 w-full max-w-md rounded-lg border border-line bg-surface px-3 text-sm text-ink placeholder:text-muted"
          />
        )}
      </div>
    </li>
  );
}
