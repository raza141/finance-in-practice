import { Flame, GraduationCap, Paperclip } from "lucide-react";
import type { ReactNode } from "react";

import type { AttemptSummary } from "@/domains/mocks/types";

import { setMyExamDate } from "../actions/myPlan";
import { Batches } from "../services/Batches";
import { StudyDays } from "../services/StudyDays";
import type { DayLog, StudentSession, StudyPlanItem } from "../types";
import { BUTTON } from "./buttons";
import { ExamCountdown } from "./ExamCountdown";
import { SidePanel } from "./SidePanel";
import { StudyCalendar } from "./StudyCalendar";

/**
 * The portal's study plan: a calendar of the plan the instructor keeps in admin Clients, the student's sessions,
 * finished mocks and exam day; beside it the programmes and every attached material. null items = couldn't load.
 */
export function StudyPlanTimeline({
  items,
  programmes,
  exam,
  goalExam = null,
  sessions = [],
  attempts = [],
  bankTopics = [],
  openMocks = [],
  readOnly = false,
  details,
  streak,
  logs,
}: {
  items: StudyPlanItem[] | null;
  programmes: string[];
  exam: { course: string; date: string; batchDate: string; picked: boolean; hideCountdown: boolean } | null;
  /** No batch: the exam day from their study goal, so a self-study student's calendar shows it too. */
  goalExam?: { course: string; date: string } | null;
  sessions?: StudentSession[];
  attempts?: AttemptSummary[];
  /** Question-bank topics: a plan topic that matches one gets a topic test. */
  bankTopics?: string[];
  /** Mocks open to the student: a scheduled one gets Start. */
  openMocks?: string[];
  /** The owner viewing as the student: nothing changes. */
  readOnly?: boolean;
  /** The study loop's detail rows, first in the side panel. */
  details?: ReactNode;
  /** Current streak, on the folded rail. */
  streak?: number;
  /** The study log by day, for the calendar's day view. */
  logs?: Record<string, DayLog>;
}) {
  const today = StudyDays.today();
  const examDay = exam ?? goalExam;
  const { days, unscheduled } = StudyDays.build({ items: items ?? [], sessions, attempts, exam: examDay, bankTopics, openMocks, today });
  const materials = (items ?? []).filter((i) => i.materialUrl);
  const done = (items ?? []).filter((i) => i.status === "done").length;
  const counted = (items ?? []).filter((i) => i.status !== "skipped").length;
  return (
    // The calendar is the work; programmes and materials fold into a rail on wide screens so it gets the room.
    <SidePanel
      label={details ? "Details" : "Programmes and materials"}
      rail={
        <span aria-hidden className="grid gap-3 border-t border-line pt-3 text-[11px]">
          {streak !== undefined && (
            <span className="grid justify-items-center gap-1">
              <Flame strokeWidth={1.75} className="size-5 text-quant" />
              <span className="tabular-nums text-ink">{streak}</span>
              <span className="text-[10px]">Streak</span>
            </span>
          )}
          <span className="grid justify-items-center gap-1">
            <GraduationCap strokeWidth={1.75} className="size-5 text-gold" />
            <span className="tabular-nums text-ink">{programmes.length}</span>
            <span className="text-[10px]">Courses</span>
          </span>
          <span className="grid justify-items-center gap-1">
            <Paperclip strokeWidth={1.75} className="size-5 text-quant" />
            <span className="tabular-nums text-ink">{materials.length}</span>
            <span className="text-[10px]">Files</span>
          </span>
        </span>
      }
      main={
        <section aria-labelledby="plan-heading" className="min-w-0 rounded-3xl border border-ink/10 bg-canvas/70 p-6 backdrop-blur-md sm:p-8">
          <div className="mb-5 flex flex-wrap items-baseline justify-between gap-3">
            <h2 id="plan-heading" className="text-2xl font-normal italic">
              Your study plan
            </h2>
            <div className="flex flex-wrap items-baseline gap-x-5 gap-y-2">
              {exam && <ExamCountdown days={StudyDays.days(today, exam.date)} hidden={exam.hideCountdown} readOnly={readOnly} />}
              {counted > 0 && <p className="text-sm text-muted">{`${done} of ${counted} topics done`}</p>}
            </div>
          </div>
          {exam && (
            // CFA sittings run over several days: each student picks theirs, inside their batch's month.
            <form action={setMyExamDate} className={`mb-5 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-2xl border p-4 text-sm ${exam.picked ? "border-line" : "border-gold/40"}`}>
              <label htmlFor="exam-day" className={exam.picked ? "text-muted" : "font-semibold text-gold"}>
                {exam.picked ? "Your exam day" : "Pick your exam day"}
              </label>
              <input
                id="exam-day"
                name="date"
                type="date"
                required
                disabled={readOnly}
                defaultValue={exam.date}
                {...Batches.examPick(exam.batchDate, today)}
                className="rounded-lg border border-line bg-surface-raised px-3 py-2 text-ink"
              />
              <button type="submit" disabled={readOnly} className={`${BUTTON} disabled:opacity-50`}>
                Save
              </button>
            </form>
          )}
          {items === null ? (
            <p className="text-sm text-muted">Couldn&rsquo;t load your study plan right now. Please refresh in a minute.</p>
          ) : (
            <StudyCalendar
              // A fresh calendar whenever what it shows changes (a saved exam day, topic, session or mock), not only on reload.
              key={JSON.stringify([days, unscheduled])}
              days={days}
              unscheduled={unscheduled}
              today={today}
              last={examDay?.date ?? StudyDays.addDays(today, 366)}
              readOnly={readOnly}
              logs={logs}
            />
          )}
        </section>
      }
    >
      {details}
      <section aria-labelledby="programmes-heading" className="rounded-3xl border border-ink/10 bg-canvas/70 p-6 backdrop-blur-md">
        <h2 id="programmes-heading" className=" text-xs text-muted ">
          Your programmes
        </h2>
        <ul className="mt-3 grid gap-2">
          {programmes.map((p) => (
            <li key={p} className="rounded-xl border border-line border-l-2 border-l-gold bg-surface-raised px-3 py-2 text-sm font-semibold text-ink">
              {p}
            </li>
          ))}
        </ul>
      </section>
      <section aria-labelledby="materials-heading" className="rounded-3xl border border-ink/10 bg-canvas/70 p-6 backdrop-blur-md">
        <h2 id="materials-heading" className=" text-xs text-muted ">
          Materials
        </h2>
        {materials.length === 0 ? (
          <p className="mt-3 text-sm text-muted">No materials yet.</p>
        ) : (
          <ul className="mt-3 grid gap-2">
            {materials.map((m) => (
              <li key={m.id}>
                <a
                  href={m.materialUrl!}
                  target="_blank"
                  rel="noreferrer"
                  className="flex items-center justify-between gap-3 rounded-xl border border-line px-3 py-2 text-sm text-ink transition-colors hover:border-quant/50 hover:text-quant"
                >
                  <span className="min-w-0 truncate">{m.topic}</span>
                </a>
              </li>
            ))}
          </ul>
        )}
      </section>
    </SidePanel>
  );
}
