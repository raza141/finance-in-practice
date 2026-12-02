"use client";

import { useRef, useState, useTransition } from "react";

import { practisePlanTopic } from "@/domains/mocks/actions/mocks";

import { moveStudyTopic, setStudyTopicDone } from "../actions/myPlan";
import { StudyDays, type StudyDayItem, type StudyTopic } from "../services/StudyDays";
import type { DayLog } from "../types";
import { BUTTON } from "./buttons";
import { PlanBookForm } from "./PlanBookForm";
import { PlanDayForm, PlanItemForm } from "./PlanItemForm";
import { TabButton } from "./StudentPortal";

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const SHOWN = 3;
const FOCUS = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-quant";
const fmt = (date: string, options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", ...options }).format(new Date(`${date}T00:00:00Z`));
const longDay = (date: string) => fmt(date, { weekday: "long", day: "numeric", month: "long" });
const shortDay = (date: string) => fmt(date, { day: "numeric", month: "short" });
const monday = (date: string) => new Date(`${date}T00:00:00Z`).getUTCDay() === 1;

/** A range is one band: square inner ends that bleed into the next cell, the coloured bar only on its first day
 * (`!` beats the chip's own 3px left bar, which otherwise repeated on every day). */
const SPAN: Record<StudyTopic["span"], string> = {
  one: "",
  start: "-mr-1.5 rounded-r-none",
  mid: "-mx-1.5 rounded-none border-l-0!",
  end: "-ml-1.5 rounded-l-none border-l-0!",
};

/** One colour per kind, Google-Calendar style: a solid bar on the left, a soft tint behind. */
const CHIP: Record<StudyDayItem["kind"], string> = {
  topic: "border-l-indigo-400 bg-indigo-400/10 text-indigo-100 hover:bg-indigo-400/20",
  session: "border-l-quant bg-quant/10 text-quant-soft hover:bg-quant/20",
  mock: "border-l-violet-400 bg-violet-400/10 text-violet-100 hover:bg-violet-400/20",
  exam: "border-l-gold-bright bg-gradient-to-r from-gold to-gold-bright font-semibold text-canvas shadow-[0_0_14px_rgb(212_175_55/0.45)]",
};
const LEGEND: [string, string][] = [
  ["bg-indigo-400", "Topic"],
  ["bg-quant", "Session"],
  ["bg-violet-400", "Mock"],
  ["bg-gold", "Exam"],
];

function chipClass(item: StudyDayItem): string {
  const base = "border-0 border-l-[3px]";
  if (item.kind !== "topic") return `${base} ${CHIP[item.kind]}`;
  if (item.mock && item.status === "planned" && !item.carried) return "border border-dashed border-violet-400/60 border-l-[3px] border-l-violet-400 bg-transparent text-violet-100 hover:bg-violet-400/10";
  if (item.carried) return "border border-dashed border-gold/70 border-l-[3px] border-l-gold bg-canvas text-ink hover:bg-surface-raised";
  if (item.status === "done") return `${base} border-l-slate-500 bg-ink/[0.03] text-muted line-through hover:bg-ink/[0.06]`;
  if (item.status === "skipped") return `${base} border-l-slate-600 bg-transparent text-muted/60 line-through`;
  return `${base} ${CHIP.topic}`;
}

function label(item: StudyDayItem): string {
  switch (item.kind) {
    case "topic":
      return `${item.status === "done" ? "✓ " : ""}${item.mock ? "Mock · " : ""}${item.topic}`;
    case "session":
      return `${item.time} · Session`;
    case "mock":
      return `${item.percent}% · ${item.title}`;
    case "exam":
      return `Exam · ${item.course}`;
  }
}

/**
 * The study plan as a calendar (Notion-like): topics, sessions, finished mocks and exam day on their days.
 * A month on wide screens, a day-by-day agenda on phones. Drag a topic to another day, or tap anything for its details.
 * Overdue topics sit on today, in gold (dashed), until they're moved or done. `readOnly`: admin view-as, nothing changes.
 */
export function StudyCalendar({
  days: initialDays,
  unscheduled,
  today,
  last,
  readOnly,
  planner,
  logs = {},
}: {
  days: Record<string, StudyDayItem[]>;
  unscheduled: StudyTopic[];
  today: string;
  /** The last day a topic can move to: exam day, or a year ahead. */
  last: string;
  readOnly: boolean;
  /** Admin: click a day to plan a book from it. */
  planner?: { clientId: string; mocks: { id: string; title: string }[] };
  /** Student: what they logged each day; a day with entries opens to them. */
  logs?: Record<string, DayLog>;
}) {
  const [days, setDays] = useState(initialDays);
  const [month, setMonth] = useState(today.slice(0, 7));
  const [open, setOpen] = useState<{ item: StudyDayItem } | { day: string } | null>(null);
  const [error, setError] = useState("");
  const [, startTransition] = useTransition();
  const dialog = useRef<HTMLDialogElement>(null);

  const show = (next: { item: StudyDayItem } | { day: string }) => {
    setOpen(next);
    setError("");
    if (!dialog.current?.open) dialog.current?.showModal();
  };
  const movable = (item: StudyDayItem): item is StudyTopic => !readOnly && item.kind === "topic" && item.status !== "skipped" && !item.startOn;
  const canDrop = (day: string) => day >= today && day <= last;

  /** Moves the topic on screen at once; puts it back if the server says no. */
  const move = (topic: StudyTopic, day: string) => {
    if (!canDrop(day) || day === topic.date) return;
    const before = days;
    const moved: StudyTopic = { ...topic, date: day, dueOn: day, carried: false };
    setDays((d) => {
      const next = { ...d, [topic.date]: (d[topic.date] ?? []).filter((x) => x.id !== topic.id) };
      next[day] = [...(next[day] ?? []), moved];
      return next;
    });
    if (open && "item" in open) setOpen({ item: moved });
    startTransition(async () => {
      const { ok } = await moveStudyTopic(topic.id, day).catch(() => ({ ok: false }));
      if (!ok) {
        setDays(before);
        setError("Couldn't move it. Please try again.");
      }
    });
  };

  const tick = (topic: StudyTopic, done: boolean) => {
    const before = days;
    const updated: StudyTopic = { ...topic, status: done ? "done" : "planned", carried: done ? false : topic.carried };
    // A range sits on many days: tick every copy.
    setDays((d) => Object.fromEntries(Object.entries(d).map(([day, list]) => [day, list.map((x) => (x.kind === "topic" && x.id === topic.id ? { ...updated, date: x.date, span: x.span } : x))])));
    setOpen({ item: updated });
    startTransition(async () => {
      const { ok } = await setStudyTopicDone(topic.id, done).catch(() => ({ ok: false }));
      if (!ok) {
        setDays(before);
        setError("Couldn't save that. Please try again.");
      }
    });
  };

  // Phones list day by day, so a range shows once: on its first day, or today once it's under way.
  const once = (item: StudyDayItem, day: string) => item.kind !== "topic" || item.span === "one" || day === (item.startOn > today ? item.startOn : today);
  const agenda = Object.keys(days)
    .filter((d) => d >= today && days[d].some((x) => once(x, d)))
    .sort();

  return (
    <div className="grid gap-4">
      {unscheduled.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-muted">Unscheduled</span>
          {unscheduled.map((u) => (
            <button key={u.id} type="button" onClick={() => show({ item: u })} className="rounded-md border border-dashed border-line px-2 py-0.5 text-xs text-ink">
              {u.topic}
            </button>
          ))}
        </div>
      )}

      {/* Wide screens: the month. */}
      <div className="hidden md:block">
        <div className="mb-2 flex items-center justify-between">
          <div className="flex flex-wrap items-center gap-x-5 gap-y-1">
            <p className="text-lg font-semibold">{fmt(`${month}-01`, { month: "long", year: "numeric" })}</p>
            <ul className="flex gap-3 text-[11px] text-muted">
              {LEGEND.map(([dot, name]) => (
                <li key={name} className="flex items-center gap-1.5">
                  <span aria-hidden className={`h-2 w-2 rounded-full ${dot}`} />
                  {name}
                </li>
              ))}
            </ul>
          </div>
          <div className="flex gap-1">
            {planner && (
              <button type="button" onClick={() => show({ day: today })} className={`h-8 rounded-md border border-quant/50 px-2.5 text-xs text-quant hover:bg-quant/10 ${FOCUS}`}>
                Plan
              </button>
            )}
            <button type="button" aria-label="Previous month" onClick={() => setMonth((m) => StudyDays.shiftMonth(m, -1))} className={`h-8 w-8 rounded-md border border-line text-muted hover:text-ink ${FOCUS}`}>
              ‹
            </button>
            <button type="button" onClick={() => setMonth(today.slice(0, 7))} className={`h-8 rounded-md border border-line px-2.5 text-xs text-muted hover:text-ink ${FOCUS}`}>
              Today
            </button>
            <button type="button" aria-label="Next month" onClick={() => setMonth((m) => StudyDays.shiftMonth(m, 1))} className={`h-8 w-8 rounded-md border border-line text-muted hover:text-ink ${FOCUS}`}>
              ›
            </button>
          </div>
        </div>
        <div className="grid grid-cols-7 gap-px overflow-hidden rounded-2xl border border-line bg-line/70 shadow-[0_20px_60px_-30px_rgb(0_0_0/0.8)]">
          {WEEKDAYS.map((w) => (
            <div key={w} className="bg-surface px-2.5 py-2 text-xs font-medium text-muted ">
              {w}
            </div>
          ))}
          {StudyDays.monthGrid(month)
            .flat()
            .map((day) => {
              const list = days[day] ?? [];
              const inMonth = day.slice(0, 7) === month;
              const logged = logs[day];
              const opens = !!planner || !!logged;
              return (
                <div
                  key={day}
                  onClick={opens ? () => show({ day }) : undefined}
                  onDragOver={(e) => canDrop(day) && !readOnly && e.preventDefault()}
                  onDrop={(e) => {
                    e.preventDefault();
                    const [from, id] = e.dataTransfer.getData("text/plain").split("|");
                    const topic = days[from]?.find((x): x is StudyTopic => x.kind === "topic" && x.id === id);
                    if (topic) move(topic, day);
                  }}
                  className={`grid min-h-28 content-start gap-1 p-1.5 ${opens ? "cursor-pointer hover:outline hover:outline-1 hover:outline-quant/40" : ""} ${day === today ? "bg-quant/[0.07] shadow-[inset_0_0_0_1px_rgb(248_250_252/0.35)]" : inMonth && day >= today ? "bg-canvas" : "bg-canvas/60"}`}
                >
                  <span className={`grid h-6 min-w-6 place-items-center justify-self-start rounded-full px-1 text-xs tabular-nums ${day === today ? "bg-quant font-semibold text-canvas" : inMonth && day >= today ? "text-ink/80" : "text-muted/40"}`}>
                    {Number(day.slice(8))}
                  </span>
                  {list.slice(0, SHOWN).map((item) => (
                    <Chip key={`${item.kind}-${item.id}`} item={item} draggable={movable(item)} changed={!!planner && item.kind === "topic" && !!item.studentChangedAt} onOpen={() => show({ item })} />
                  ))}
                  {logged && <span className="px-1 text-[11px] text-muted tabular-nums">{`${hours(logged)} logged`}</span>}
                  {list.length > SHOWN && (
                    <button type="button" onClick={(e) => (e.stopPropagation(), show({ day }))} className="text-left text-[11px] text-muted hover:text-ink">
                      +{list.length - SHOWN} more
                    </button>
                  )}
                </div>
              );
            })}
        </div>
      </div>

      {/* Phones: from today, day by day. */}
      <ol className="grid gap-4 md:hidden">
        {agenda.length === 0 && <li className="text-sm text-muted">Nothing planned from today.</li>}
        {agenda.map((day) => (
          <li key={day}>
            <p className={`text-xs ${day === today ? "font-semibold text-quant" : "text-muted"}`}>{day === today ? "Today" : longDay(day)}</p>
            <div className="mt-1.5 grid gap-1.5">
              {days[day].filter((x) => once(x, day)).map((item) => (
                <button key={`${item.kind}-${item.id}`} type="button" onClick={() => show({ item })} className={`rounded-lg px-3 py-2.5 text-left text-sm font-medium transition-colors ${chipClass(item)} ${FOCUS}`}>
                  {label(item)}
                  {item.kind === "topic" && item.startOn && ` · until ${shortDay(item.dueOn)}`}
                  {item.kind === "topic" && item.carried && <span className="sr-only"> (overdue)</span>}
                </button>
              ))}
            </div>
          </li>
        ))}
      </ol>

      <dialog
        ref={dialog}
        onClose={() => setOpen(null)}
        onClick={(e) => e.target === dialog.current && dialog.current?.close()}
        className={`m-auto ${planner ? "w-[min(40rem,calc(100vw-2rem))]" : "w-[min(26rem,calc(100vw-2rem))]"} rounded-2xl border border-line bg-canvas p-0 text-ink backdrop:bg-black/60`}
      >
        {open && (
          <div className="grid gap-4 p-5">
            {"day" in open ? (
              <>
                <h3 className="font-semibold">{longDay(open.day)}</h3>
                <div className="grid gap-1.5">
                  {(days[open.day] ?? []).map((item) => (
                    <button key={`${item.kind}-${item.id}`} type="button" onClick={() => show({ item })} className={`rounded-lg px-3 py-2 text-left text-sm font-medium transition-colors ${chipClass(item)}`}>
                      {label(item)}
                    </button>
                  ))}
                </div>
                {logs[open.day] && <DayLogView log={logs[open.day]} planned={(days[open.day] ?? []).filter((x) => x.kind === "topic").map(label)} />}
                {planner && <PlanDayForm key={`free-${open.day}`} clientId={planner.clientId} day={open.day} />}
                {planner && <PlanBookForm key={open.day} clientId={planner.clientId} from={open.day} mocks={planner.mocks} />}
              </>
            ) : planner && open.item.kind === "topic" ? (
              <PlanItemForm key={open.item.id} item={open.item} clientId={planner.clientId} mocks={planner.mocks} />
            ) : (
              <Details key={`${open.item.kind}-${open.item.id}`} item={open.item} today={today} last={last} readOnly={readOnly} onMove={move} onTick={tick} />
            )}
            {error && (
              <p role="alert" className="text-sm text-red-300">
                {error}
              </p>
            )}
            <button type="button" onClick={() => dialog.current?.close()} className="justify-self-end text-sm text-muted hover:text-ink">
              Close
            </button>
          </div>
        )}
      </dialog>
    </div>
  );
}

const hours = (log: DayLog) => `${Math.round(log.minutes.reduce((n, [, m]) => n + m, 0) / 6) / 10} h`;

/** A day's log: minutes by type, accuracy, confidence and errors, and what was planned against what was done. */
function DayLogView({ log, planned }: { log: DayLog; planned: string[] }) {
  const byType = Map.groupBy(log.minutes, ([type]) => type);
  const rows: [string, string][] = [
    ["Logged", [...byType].map(([type, list]) => `${type} ${list.reduce((n, [, m]) => n + m, 0)} min`).join(" · ")],
    ["Accuracy", log.attempted > 0 ? `${Math.round((log.correct / log.attempted) * 100)}% · ${log.correct} of ${log.attempted}` : "–"],
    ["Confidence", log.confidence.length ? log.confidence.join(", ") : "–"],
    ["Planned", planned.length ? planned.join(" · ") : "–"],
    ["Done", log.modules.length ? log.modules.join(" · ") : "–"],
  ];
  return (
    <div className="grid gap-2 border-t border-line pt-3 text-sm">
      <dl className="grid gap-1.5">
        {rows.map(([k, v]) => (
          <div key={k} className="grid grid-cols-[6.5rem_1fr] gap-3">
            <dt className="text-muted">{k}</dt>
            <dd className="min-w-0 tabular-nums">{v}</dd>
          </div>
        ))}
        {log.errors.map((e, i) => (
          <div key={i} className="grid grid-cols-[6.5rem_1fr] gap-3">
            <dt className="text-muted">{i === 0 ? "Biggest error" : ""}</dt>
            <dd className="min-w-0">{e}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

/** `changed`: admin only, the student moved or ticked it since the owner last saved it. */
function Chip({ item, draggable, changed, onOpen }: { item: StudyDayItem; draggable: boolean; changed: boolean; onOpen: () => void }) {
  const span = item.kind === "topic" ? item.span : "one";
  // A band names itself on its first day and at the start of each week row; the days between stay plain.
  const named = span === "one" || span === "start" || monday(item.date);
  return (
    <button
      type="button"
      draggable={draggable}
      onDragStart={(e) => e.dataTransfer.setData("text/plain", `${item.date}|${item.id}`)}
      onClick={(e) => (e.stopPropagation(), onOpen())}
      title={label(item)}
      aria-label={named ? undefined : label(item)}
      className={`block min-h-6 w-auto truncate rounded-[5px] px-1.5 py-1 text-left text-[11px] leading-tight font-medium transition-colors ${chipClass(item)} ${SPAN[span]} ${changed ? "ring-1 ring-gold" : ""} ${draggable ? "cursor-grab" : ""} ${FOCUS}`}
    >
      {named ? label(item) : "\u00a0"}
      {item.kind === "topic" && item.carried && <span className="sr-only"> (overdue)</span>}
    </button>
  );
}

/** What one item is, and what can be done with it (topics only, and never in view-as). */
function Details({
  item,
  today,
  last,
  readOnly,
  onMove,
  onTick,
}: {
  item: StudyDayItem;
  today: string;
  last: string;
  readOnly: boolean;
  onMove: (topic: StudyTopic, day: string) => void;
  onTick: (topic: StudyTopic, done: boolean) => void;
}) {
  const [to, setTo] = useState(item.kind === "topic" && item.dueOn >= today ? item.dueOn : today);
  switch (item.kind) {
    case "session":
      return (
        <div className="grid gap-1">
          <h3 className="font-semibold">Session · {item.course}</h3>
          <p className="text-sm text-muted">
            {longDay(item.date)}, {item.time} · {item.place}
            {item.pending && " · waiting for approval"}
          </p>
          {item.meetingUrl && (
            <a href={item.meetingUrl} target="_blank" rel="noreferrer" className={`${BUTTON} mt-2 justify-self-start`}>
              Join
            </a>
          )}
        </div>
      );
    case "mock":
      return (
        <div className="grid gap-1">
          <h3 className="font-semibold">{item.title}</h3>
          <p className="text-sm text-muted">
            {longDay(item.date)} · {item.percent}%
          </p>
          <a href={`/student/mocks/${item.id}`} className={`${BUTTON} mt-2 justify-self-start`}>
            Review
          </a>
        </div>
      );
    case "exam":
      return (
        <div className="grid gap-1">
          <h3 className="font-semibold text-gold">Exam · {item.course}</h3>
          <p className="text-sm text-muted">
            {longDay(item.date)} · {item.days === 0 ? "today" : `in ${item.days} days`}
          </p>
        </div>
      );
    case "topic":
      return (
        <div className="grid gap-3">
          <div>
            <h3 className="font-semibold">{label(item)}</h3>
            <p className={`text-sm ${item.carried ? "text-gold" : "text-muted"}`}>
              {item.dueOn ? (item.carried ? `Was due ${longDay(item.dueOn)}` : item.startOn ? `${longDay(item.startOn)} – ${longDay(item.dueOn)}` : longDay(item.dueOn)) : "Not scheduled yet"}
            </p>
            {item.note && <p className="mt-2 text-sm text-ink/80">{item.note}</p>}
          </div>
          {!readOnly && item.status !== "skipped" && (
            <>
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={item.status === "done"} onChange={(e) => onTick(item, e.target.checked)} className="h-4 w-4 accent-[var(--color-quant)]" />
                Done
              </label>
              {item.status === "planned" && !item.startOn && (
                <label className="flex items-center gap-2 text-sm text-muted">
                  Date
                  <input
                    type="date"
                    value={to}
                    min={today}
                    max={last}
                    onChange={(e) => {
                      setTo(e.target.value);
                      if (e.target.value && e.target.value !== item.date) onMove(item, e.target.value);
                    }}
                    className={`h-10 rounded-md border border-line bg-surface px-2 text-ink ${FOCUS}`}
                  />
                </label>
              )}
            </>
          )}
          <div className="flex flex-wrap gap-2">
            {!readOnly && item.mock?.open && item.status === "planned" && (
              <a href={`/student/mocks/start/${item.mock.id}`} className={BUTTON}>
                Start mock
              </a>
            )}
            {item.materialUrl && (
              <a href={item.materialUrl} target="_blank" rel="noreferrer" className={BUTTON}>
                Material
              </a>
            )}
            {!readOnly && item.test && !item.mock && item.status === "planned" && (
              <form action={practisePlanTopic}>
                <input type="hidden" name="topic" value={item.topic} />
                <button type="submit" className={BUTTON}>
                  Topic test
                </button>
              </form>
            )}
            {!readOnly && item.status === "planned" && (
              <TabButton tab="book" notes={`Session on: ${item.topic}`} className={BUTTON}>
                Book a session
              </TabButton>
            )}
          </div>
        </div>
      );
  }
}
