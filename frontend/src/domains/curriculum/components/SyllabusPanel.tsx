"use client";

import {
  ChevronDown,
  ClipboardCheck,
  Download,
  FileText,
  ListChecks,
  MessageCircleQuestion,
  Play,
} from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";

import {
  readTimer,
  writeTimer,
} from "@/domains/accountability/components/StudyTimer";
import { StudyTimerClock } from "@/domains/accountability/services/StudyTimerClock";
import type { StudyKind } from "@/domains/accountability/types";
import { practisePlanTopic } from "@/domains/mocks/actions/mocks";
import { usePortalTab } from "@/domains/students/components/StudentPortal";
import { BUTTON } from "@/domains/students/components/buttons";

import { saveEocTotal, saveLosMark } from "../actions/losProgress";
import { Curriculum, type Rollup } from "../services/Curriculum";
import { LosProgressContract } from "../services/LosProgressContract";
import type {
  Confidence,
  CurriculumData,
  Los,
  LosMark,
  Reading,
  WeightShare,
} from "../types";

export type Mark = Pick<LosMark, "confidence" | "ask" | "note">;
type Filter = "all" | "calc" | "weak" | "unmarked" | "ask";

const CARD =
  "rounded-3xl border border-ink/10 bg-canvas/70 p-6 backdrop-blur-md sm:p-8";
/** Red, gold, emerald with their word (docs/brand.md §3: the study log's weak / building / strong). */
const CONFIDENCE: Record<Confidence, { label: string; on: string }> = {
  weak: { label: "Weak", on: "border-red-300 text-red-300" },
  building: { label: "Building", on: "border-gold text-gold" },
  strong: { label: "Strong", on: "border-emerald-300 text-emerald-300" },
};
export const EMPTY: Mark = { confidence: null, ask: false, note: null };
const FILTERS: readonly (readonly [Filter, string])[] = [
  ["all", "All"],
  ["calc", "Calculations"],
  ["weak", "Weak"],
  ["unmarked", "Not marked"],
  ["ask", "Ask in session"],
];
/** Under 16px, iOS zooms into a field on focus. */
const FIELD =
  "rounded-lg border border-line bg-surface text-base text-ink sm:text-sm";

/** "7 Dec" from "2026-12-07", the same on server and browser. */
function day(date: string): string {
  return new Date(`${date}T00:00:00Z`).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  });
}

/** One row per LOS, every column the student's own spreadsheet would hold. Opens in Excel (BOM for UTF-8). */
function downloadCsv(
  c: Curriculum,
  marks: Record<string, Mark>,
  minutes: Rollup,
  totals: Record<string, number>,
) {
  const cell = (v: string | number | null | undefined) =>
    `"${String(v ?? "").replaceAll('"', '""')}"`;
  const head = [
    "Subject",
    "Reading",
    "Title",
    "LOS",
    "Statement",
    "Confidence",
    "Ask in session",
    "Note",
    "Reading minutes",
    "EOC done",
    "EOC correct",
    "EOC total",
    "Last studied",
  ];
  const rows = c.readings.flatMap((r) =>
    r.los.map((l) => {
      const m = marks[c.losId(l)] ?? EMPTY;
      const eoc = minutes.eoc[r.n];
      return [
        c.subjects.find((s) => s.code === r.subject)?.name,
        r.n,
        r.title,
        l.id,
        l.text,
        m.confidence ? CONFIDENCE[m.confidence].label : "",
        m.ask ? "Yes" : "",
        m.note,
        minutes.reading[r.n] ?? 0,
        eoc?.attempted ?? 0,
        eoc?.correct ?? 0,
        totals[c.readingId(r)],
        minutes.last[r.n],
      ];
    }),
  );
  const csv =
    "\uFEFF" +
    [head, ...rows].map((row) => row.map(cell).join(",")).join("\r\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(
    new Blob([csv], { type: "text/csv;charset=utf-8" }),
  );
  a.download = `cfa-l${c.level}-${c.data.year}-syllabus.csv`;
  a.click();
  URL.revokeObjectURL(a.href);
}

/** Pre-fills the study timer with a reading (it opens on Plan). A session already running keeps going. */
function startReading(
  timer: { storageKey: string; target: number },
  topic: string | null,
  readingId: string,
  kind: StudyKind,
) {
  if (readTimer(timer.storageKey)) return;
  writeTimer(
    timer.storageKey,
    StudyTimerClock.start(Date.now(), timer.target, { kind, topic, readingId }),
  );
}

export interface SyllabusProps {
  data: CurriculumData;
  marks: LosMark[];
  /** Minutes by reading number and subject code; EOC questions done and last day studied by reading number (Curriculum.rollup). */
  minutes: Rollup;
  /** The student's EOC question count per reading id. */
  eocTotals: Record<string, number>;
  /** Marks can change: a live goal at this syllabus's level, and not an admin viewing as the student. */
  canMark: boolean;
  /** The study timer on this device; null hides Start (no live goal, or view-as). */
  timer: { storageKey: string; target: number } | null;
  /** Reading ids with the tutor's notes (reading_notes, 098); each opens on its own page. */
  noted: readonly string[];
  /** Per reading id with FIP end-of-chapter cases: how many, how many the student finished, and their latest marks. */
  practice: Record<string, PracticeSummary>;
}

export type PracticeSummary = { cases: number; done: number; score: number; total: number };

/** The Level II or III syllabus under Plan: subject, reading, LOS, each LOS marked by the student. */
export function SyllabusPanel({
  data,
  marks: initial,
  eocTotals,
  minutes,
  canMark,
  timer,
  noted,
  practice,
}: SyllabusProps) {
  const c = useMemo(() => new Curriculum(data), [data]);
  // ?reading=L2.2027.19 (Open in syllabus): that reading opens and comes into view.
  const focus = useSearchParams().get("reading");
  useEffect(() => {
    if (focus) document.getElementById(`reading-${focus}`)?.scrollIntoView({ block: "start" });
  }, [focus]);
  const [marks, setMarks] = useState<Record<string, Mark>>(() =>
    Object.fromEntries(initial.map((m) => [m.losId, m])),
  );
  const [totals, setTotals] = useState(eocTotals);
  const [filter, setFilter] = useState<Filter>("all");
  const [error, setError] = useState<string | null>(null);
  const go = usePortalTab();
  const subjectLos = (code: string) => c.readingsOf(code).flatMap((r) => r.los);
  const shares = useMemo(
    () =>
      Object.fromEntries(
        c.weightShares(minutes.subject).map((s) => [s.code, s]),
      ),
    [c, minutes.subject],
  );

  const all = c.readings.flatMap((r) => r.los);
  const markOf = (los: Los) => marks[c.losId(los)] ?? EMPTY;
  const tests: Record<Filter, (los: Los) => boolean> = {
    all: () => true,
    calc: Curriculum.isCalculation,
    weak: (l) => markOf(l).confidence === "weak",
    unmarked: (l) => !markOf(l).confidence,
    ask: (l) => markOf(l).ask,
  };
  const shows = tests[filter];
  const counts = Object.fromEntries(
    FILTERS.map(([id]) => [id, all.filter(tests[id]).length]),
  ) as Record<Filter, number>;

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

  async function saveTotal(readingId: string, total: number | null) {
    const before = totals[readingId];
    const put = (t: number | null | undefined) =>
      setTotals((all) =>
        Object.fromEntries([
          ...Object.entries(all).filter(([id]) => id !== readingId),
          ...(t ? [[readingId, t]] : []),
        ]),
      );
    put(total);
    setError(null);
    const result = await saveEocTotal(readingId, total);
    if (!result.ok) {
      put(before);
      setError(result.message ?? "Couldn't save. Refresh and try again.");
    }
  }

  function start(reading: Reading, kind: StudyKind) {
    if (!timer) return;
    startReading(
      timer,
      c.moduleOf(reading.subject) ?? null,
      c.readingId(reading),
      kind,
    );
    go("plan");
  }

  return (
    <section aria-labelledby="syllabus-heading" className={CARD}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="syllabus-heading" className="text-2xl font-normal italic">
          Syllabus
        </h2>
        <button
          type="button"
          onClick={() => downloadCsv(c, marks, minutes, totals)}
          className={BUTTON}
        >
          <Download aria-hidden strokeWidth={2} className="size-3.5" />
          Download CSV
        </button>
      </div>
      <Summary c={c} marks={marks} minutes={minutes} totals={totals} />
      <div
        role="group"
        aria-label="Show LOS"
        className="mt-6 flex flex-wrap gap-1"
      >
        {FILTERS.map(([id, label]) => (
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
      {error && (
        <p role="alert" className="mt-3 text-sm text-red-300">
          {error}
        </p>
      )}

      <div className="mt-6 grid gap-8">
        {c.subjects.map((s) => {
          const readings = c
            .readingsOf(s.code)
            .filter((r) => (r.todo ? filter === "all" : r.los.some(shows)));
          if (readings.length === 0) return null;
          return (
            <section key={s.code} aria-labelledby={`subject-${s.code}`}>
              <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-line pb-2">
                <div className="grid gap-1">
                  <h3
                    id={`subject-${s.code}`}
                    className="text-lg font-semibold"
                  >
                    {s.name}
                  </h3>
                  <SubjectFigures
                    minutes={minutes.subject[s.code] ?? 0}
                    weight={`${s.weightMin}–${s.weightMax}%`}
                    share={shares[s.code]}
                    strong={
                      subjectLos(s.code).filter(
                        (l) => markOf(l).confidence === "strong",
                      ).length
                    }
                    los={subjectLos(s.code).length}
                  />
                </div>
                {/* The question bank holds Level II questions by these names; Level III has none yet. */}
                {canMark && c.level === 2 && (
                  <form action={practisePlanTopic}>
                    <input
                      type="hidden"
                      name="topic"
                      value={c.moduleOf(s.code) ?? s.name}
                    />
                    <button type="submit" className={BUTTON}>
                      <ClipboardCheck
                        aria-hidden
                        strokeWidth={2}
                        className="size-3.5"
                      />
                      Topic test
                    </button>
                  </form>
                )}
              </div>
              <ul className="divide-y divide-line/60">
                {readings.map((r) => (
                  <li key={r.n} id={`reading-${c.readingId(r)}`} className="scroll-mt-24">
                    <ReadingRow
                      key={filter}
                      reading={r}
                      open={filter !== "all" || focus === c.readingId(r)}
                      minutes={minutes.reading[r.n] ?? 0}
                      strong={
                        r.los.filter(
                          (l) => marks[c.losId(l)]?.confidence === "strong",
                        ).length
                      }
                      eoc={{
                        ...(minutes.eoc[r.n] ?? { attempted: 0, correct: 0 }),
                        total: totals[c.readingId(r)] ?? null,
                      }}
                      last={minutes.last[r.n] ?? null}
                      onStart={
                        timer && canMark ? () => start(r, "reading") : null
                      }
                    >
                      <EocRow
                        key={totals[c.readingId(r)] ?? "none"}
                        done={minutes.eoc[r.n] ?? { attempted: 0, correct: 0 }}
                        total={totals[c.readingId(r)] ?? null}
                        readingN={r.n}
                        canMark={canMark}
                        onTotal={(t) => saveTotal(c.readingId(r), t)}
                        onStart={
                          timer && canMark ? () => start(r, "eoc") : null
                        }
                      />
                      <StudyLinks
                        id={c.readingId(r)}
                        notes={noted.includes(c.readingId(r))}
                        practice={practice[c.readingId(r)]}
                      />
                      <ul className="grid gap-4 pb-4 pl-1">
                        {r.los.filter(shows).map((l) => (
                          <LosRow
                            key={`${l.id}:${markOf(l).note ?? ""}`}
                            los={l}
                            mark={marks[c.losId(l)] ?? EMPTY}
                            canMark={canMark}
                            onSave={(next) => save(c.losId(l), next)}
                          />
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

function SubjectFigures({
  minutes,
  weight,
  share,
  strong,
  los,
}: {
  minutes: number;
  weight: string;
  share?: WeightShare;
  strong: number;
  los: number;
}) {
  return (
    <p className="flex flex-wrap gap-x-3 text-sm text-muted tabular-nums">
      <span>{`${strong}/${los} LOS strong`}</span>
      <span>{minutes ? StudyTimerClock.span(minutes) : "0 min"}</span>
      <span>{`Exam weight ${weight}`}</span>
      {share?.status && (
        <span className="font-semibold text-gold">{`${Math.round(share.percent)}% of your time · ${share.status === "under" ? "under" : "over"} its weight`}</span>
      )}
    </p>
  );
}

/** A reading's way into Study: the tutor's notes, and its FIP practice with how far the student is. */
function StudyLinks({ id, notes, practice }: { id: string; notes: boolean; practice?: PracticeSummary }) {
  if (!notes && !practice) return null;
  const LINK = "inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-ink hover:text-quant sm:min-h-0";
  return (
    <div className="mb-4 ml-1 flex flex-wrap gap-x-6 gap-y-1 sm:ml-[4rem]">
      {notes && (
        <Link href={`/student/study/${id}`} className={LINK}>
          <FileText aria-hidden strokeWidth={1.75} className="size-4 text-muted" />
          Read the notes
        </Link>
      )}
      {practice && (
        <Link href={`/student/study/${id}?part=practice`} className={LINK}>
          <ListChecks aria-hidden strokeWidth={1.75} className="size-4 text-muted" />
          Practice
          <span className="font-normal text-muted">
            {practice.done ? `${practice.done} of ${practice.cases} cases · ${practice.score}/${practice.total}` : `${practice.cases} ${practice.cases === 1 ? "case" : "cases"}`}
          </span>
        </Link>
      )}
    </div>
  );
}

function ReadingRow({
  reading,
  open,
  minutes,
  strong,
  eoc,
  last,
  onStart,
  children,
}: {
  reading: Reading;
  open: boolean;
  minutes: number;
  strong: number;
  eoc: { attempted: number; total: number | null };
  last: string | null;
  onStart: (() => void) | null;
  children: React.ReactNode;
}) {
  const head = (
    <span className="flex min-w-0 flex-1 items-baseline gap-3">
      <span className="w-8 shrink-0 text-sm text-muted tabular-nums">
        {reading.n}
      </span>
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
    // Start sits beside the summary, not in it: a button inside <summary> also opens and shuts the row.
    <div className="relative">
      <details open={open} className="group">
        <summary
          className={`flex cursor-pointer list-none flex-wrap items-center gap-x-3 gap-y-1 py-3 text-sm sm:flex-nowrap [&::-webkit-details-marker]:hidden ${onStart ? "pr-24" : ""}`}
        >
          <ChevronDown
            aria-hidden
            strokeWidth={1.75}
            className="size-4 shrink-0 text-muted transition-transform group-open:rotate-180"
          />
          {head}
          <span className="ml-7 flex shrink-0 gap-3 text-muted tabular-nums sm:ml-0">
            <span>{`${strong}/${reading.los.length} strong`}</span>
            <span className="hidden w-20 text-right md:inline">
              {eoc.total
                ? `EOC ${eoc.attempted}/${eoc.total}`
                : eoc.attempted
                  ? `EOC ${eoc.attempted}`
                  : ""}
            </span>
            <span className="hidden w-16 text-right md:inline">
              {last ? day(last) : ""}
            </span>
            <span className="text-right sm:w-16">
              {minutes ? StudyTimerClock.span(minutes) : ""}
            </span>
          </span>
        </summary>
        {children}
      </details>
      {onStart && (
        <button
          type="button"
          onClick={onStart}
          className={`${BUTTON} absolute top-2 right-0 h-9`}
        >
          <Play aria-hidden strokeWidth={2} className="size-3.5" />
          Start
        </button>
      )}
    </div>
  );
}

/** A reading's EOC questions: done and accuracy from the study log, the total typed once from the student's book. */
function EocRow({
  done,
  total,
  readingN,
  canMark,
  onTotal,
  onStart,
}: {
  done: { attempted: number; correct: number };
  total: number | null;
  readingN: number;
  canMark: boolean;
  onTotal: (total: number | null) => void;
  onStart: (() => void) | null;
}) {
  const [value, setValue] = useState(total ? String(total) : "");
  const facts = [
    `${done.attempted} done`,
    done.attempted
      ? `${Math.round((done.correct / done.attempted) * 100)}% correct`
      : null,
    total ? `${Math.max(total - done.attempted, 0)} left` : null,
  ].filter(Boolean);
  function commit() {
    const next = value.trim() === "" ? null : Number(value);
    if (next !== total) onTotal(next);
  }
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 pb-4 pl-1 text-sm sm:pl-[4rem]">
      <span className="font-semibold text-ink">Book EOC questions</span>
      <span className="text-muted tabular-nums">{facts.join(" · ")}</span>
      {canMark ? (
        <label className="flex items-center gap-2 text-muted">
          Total
          <input
            type="number"
            inputMode="numeric"
            min={1}
            max={LosProgressContract.MAX_EOC}
            aria-label={`EOC questions in reading ${readingN}`}
            value={value}
            onChange={(e) => setValue(e.target.value)}
            onBlur={commit}
            onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
            className={`${FIELD} h-9 w-20 px-2 tabular-nums`}
          />
        </label>
      ) : total ? (
        <span className="text-muted tabular-nums">{`of ${total}`}</span>
      ) : null}
      {onStart && (
        <button type="button" onClick={onStart} className={BUTTON}>
          <ListChecks aria-hidden strokeWidth={2} className="size-3.5" />
          Start EOC
        </button>
      )}
    </div>
  );
}

export function LosRow({
  los,
  mark,
  canMark,
  onSave,
}: {
  los: Los;
  mark: Mark;
  canMark: boolean;
  onSave: (next: Mark) => void;
}) {
  const [note, setNote] = useState(mark.note ?? "");
  const pill = (on: boolean, tone: string) =>
    `rounded-full border px-3 py-1.5 text-xs sm:py-1 transition-colors disabled:cursor-default ${on ? `${tone} font-semibold` : "border-line text-muted enabled:hover:text-ink"}`;
  return (
    <li className="grid gap-2 sm:grid-cols-[3rem_1fr]">
      <span className="text-sm font-semibold text-muted tabular-nums">
        {los.id}
      </span>
      <div className="grid gap-2">
        <p className="text-sm text-ink">{los.text}</p>
        <div className="flex flex-wrap items-center gap-1.5">
          <div
            role="group"
            aria-label={`How sure are you of ${los.id}`}
            className="flex gap-1.5"
          >
            {Curriculum.CONFIDENCES.map((c) => (
              <button
                key={c}
                type="button"
                disabled={!canMark}
                aria-pressed={mark.confidence === c}
                onClick={() =>
                  onSave({
                    ...mark,
                    confidence: mark.confidence === c ? null : c,
                  })
                }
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
            onClick={() =>
              onSave({
                ...mark,
                ask: !mark.ask,
                note: mark.ask ? null : mark.note,
              })
            }
            className={`inline-flex items-center gap-1.5 ${pill(mark.ask, "border-ink/60 text-ink")}`}
          >
            <MessageCircleQuestion
              aria-hidden
              strokeWidth={1.75}
              className="size-3.5"
            />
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
            onBlur={() =>
              note.trim() !== (mark.note ?? "") &&
              onSave({ ...mark, note: note.trim() || null })
            }
            onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
            className={`${FIELD} h-10 w-full max-w-md px-3 placeholder:text-muted`}
          />
        )}
      </div>
    </li>
  );
}

/** The spreadsheet's top row: LOS by confidence, readings studied, EOC questions and time. Figures only. */
function Summary({
  c,
  marks,
  minutes,
  totals,
}: {
  c: Curriculum;
  marks: Record<string, Mark>;
  minutes: Rollup;
  totals: Record<string, number>;
}) {
  const los = c.readings.flatMap((r) => r.los);
  const by = (conf: Confidence) =>
    los.filter((l) => marks[c.losId(l)]?.confidence === conf).length;
  const parts = [
    { label: "Strong", n: by("strong"), bar: "bg-emerald-300" },
    { label: "Building", n: by("building"), bar: "bg-gold" },
    { label: "Weak", n: by("weak"), bar: "bg-red-300" },
  ];
  const unmarked = los.length - parts.reduce((n, p) => n + p.n, 0);
  const readings = c.readings.filter((r) => !r.todo && r.los.length > 0);
  const studied = readings.filter((r) => minutes.reading[r.n]).length;
  const done = Object.values(minutes.eoc).reduce((n, e) => n + e.attempted, 0);
  const total = Object.values(totals).reduce((n, t) => n + t, 0);
  const time = Object.values(minutes.subject).reduce((n, m) => n + m, 0);
  const figures = [
    ["LOS marked", `${los.length - unmarked}/${los.length}`],
    ["Readings studied", `${studied}/${readings.length}`],
    ["Book EOC questions", total ? `${done}/${total}` : String(done)],
    ["Time logged", time ? StudyTimerClock.span(time) : "0 min"],
  ];
  return (
    <div className="mt-6 grid gap-4">
      <dl className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        {figures.map(([label, value]) => (
          <div key={label}>
            <dt className="text-xs text-muted">{label}</dt>
            <dd className="text-xl font-semibold text-ink tabular-nums">
              {value}
            </dd>
          </div>
        ))}
      </dl>
      <div>
        <div
          aria-hidden
          className="flex h-2 overflow-hidden rounded-full bg-line"
        >
          {parts.map(
            (p) =>
              p.n > 0 && (
                <span
                  key={p.label}
                  className={p.bar}
                  style={{ width: `${(p.n / los.length) * 100}%` }}
                />
              ),
          )}
        </div>
        <p className="mt-2 flex flex-wrap gap-x-4 text-xs text-muted tabular-nums">
          {parts.map((p) => (
            <span key={p.label} className="inline-flex items-center gap-1.5">
              <span aria-hidden className={`size-2 rounded-full ${p.bar}`} />
              {`${p.label} ${p.n}`}
            </span>
          ))}
          <span>{`Not marked ${unmarked}`}</span>
        </p>
      </div>
    </div>
  );
}
