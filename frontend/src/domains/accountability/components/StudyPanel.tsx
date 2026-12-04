import { Bell, BookOpen, ChartLine, Check, ClipboardCheck, Flame, ShieldCheck, Snowflake, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

import { BUTTON, JOIN_BUTTON } from "@/domains/students/components/buttons";
import { ExamCountdown } from "@/domains/students/components/ExamCountdown";
import { TabButton } from "@/domains/students/components/StudentPortal";

import { removeStudyTime } from "../actions/study";
import { StreakEngine } from "../services/StreakEngine";
import { StudyGoalContract } from "../services/StudyGoalContract";
import { StudyFormat as F } from "../services/StudyFormat";
import type { StudentProgress } from "../services/StudyProgress";
import { StudyStatus, type Pace, type Signal } from "../services/StudyStatus";
import { TopicAccuracy, type TopicStatus } from "../services/TopicAccuracy";
import type { GoalOption, LogEntry } from "../types";
import { StudyDialog } from "./StudyDialog";
import { StudyGoalForm, StudyLogForm } from "./StudyForms";

const CARD = "min-w-0 rounded-3xl border border-ink/10 bg-canvas/70 p-6 backdrop-blur-md sm:p-8";

/** The loop on the Study plan tab: onboarding until there's a goal, then a strip with the score, the key figures and the two actions. */
export function StudyPanel({
  progress,
  options,
  log,
  entries,
  planItems,
  today,
  showCountdown,
  canPractise,
  readOnly,
  timer = null,
}: {
  progress: StudentProgress | null;
  options: GoalOption[];
  log: LogEntry[];
  /** Every entry for the goal's course, newest first. */
  entries: LogEntry[];
  /** The study plan's items, for plan position; null when it couldn't load. */
  planItems: readonly { dueOn: string | null; status: string }[] | null;
  today: string;
  /** False when the calendar below already counts down to their batch's exam. */
  showCountdown: boolean;
  canPractise: boolean;
  readOnly: boolean;
  /** The study timer (StudyTimer), shown under the status panel; null in view-as. */
  timer?: ReactNode;
}) {
  if (!progress)
    return (
      <section aria-labelledby="goal-heading" className={CARD}>
        <h2 id="goal-heading" className="mb-5 text-2xl font-normal italic">
          Set your study goal
        </h2>
        <StudyGoalForm options={options} saved={null} today={today} readOnly={readOnly} />
      </section>
    );

  const { goal, plan, streak, schedule } = progress;
  const { earnBack } = streak;
  const todayLine = plan.perDay === null ? null : plan.restDay ? "rest day" : plan.todayHours > 0 ? `${F.toDo(plan.todayHours)} left today` : "done today";
  const practise = earnBack && canPractise;
  return (
    <section aria-labelledby="track-heading" className={CARD}>
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
        <h2 id="track-heading" className="text-2xl font-normal italic">
          Your progress
        </h2>
        {showCountdown && plan.daysLeft !== null && plan.daysLeft >= 0 && <ExamCountdown days={plan.daysLeft} hidden={goal.hideCountdown} readOnly={readOnly} />}
      </div>

      <StatusPanel progress={progress} entries={entries} planItems={planItems} />
      {timer && <div className="mt-5">{timer}</div>}

      <div className="mt-5 flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
        <p className="flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-1">
          <span className="text-sm text-muted tabular-nums">
            {[`${F.hours(plan.hoursDone)} of ${goal.targetHours} h`, todayLine, F.count(streak.current, "day") + " streak"].filter(Boolean).join(" · ")}
          </span>
        </p>
        <div className="grid w-full grid-cols-2 gap-3 sm:flex sm:w-auto">
          <StudyDialog label="Log study time" title="Log study time" buttonClass={practise ? BUTTON : JOIN_BUTTON}>
            <StudyLogForm today={progress.today} startedOn={goal.startedOn} modules={StudyGoalContract.modules(goal.level)} readOnly={readOnly} />
            {log.length > 0 && (
              <ul aria-label="Logged in the last two days" className="divide-y divide-line border-t border-line text-sm">
                {log.map((entry) => (
                  <li key={entry.id} className="flex min-h-11 items-center justify-between gap-3 py-1">
                    <span className="min-w-0">
                      {[
                        F.day(entry.date),
                        `${entry.minutes} min`,
                        StudyGoalContract.KIND_LABEL[entry.kind] ?? entry.kind,
                        entry.topic,
                        entry.attempted ? `${entry.correct}/${entry.attempted} · ${Math.round(((entry.correct ?? 0) / entry.attempted) * 100)}%` : null,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </span>
                    {!readOnly && (
                      <form action={removeStudyTime}>
                        <input type="hidden" name="id" value={entry.id} />
                        <button type="submit" className={`${BUTTON} min-h-11`}>
                          Remove
                        </button>
                      </form>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </StudyDialog>
          <StudyDialog label="Edit goal" title="Edit study goal" buttonClass={BUTTON}>
            <StudyGoalForm
              options={options}
              today={progress.today}
              readOnly={readOnly}
              saved={{
                course: goal.course,
                examOn: goal.examOn,
                startedOn: goal.startedOn,
                targetHours: goal.targetHours,
                hoursPerDay: goal.hoursPerDay,
                priorHours: goal.priorMinutes / 60,
                studyDays: schedule.days,
                timeZone: schedule.timeZone,
                reminders: goal.reminders,
              }}
            />
          </StudyDialog>
        </div>
      </div>

      <ModuleAccuracy rows={TopicAccuracy.rows(entries, StudyGoalContract.modules(goal.level))} mockErrors={TopicAccuracy.mockErrors(entries)} />

      {earnBack && (
        <div role="status" className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-dashed border-gold p-4">
          <div className="flex min-w-0 items-center gap-3">
            <Flame aria-hidden strokeWidth={1.75} className="size-5 shrink-0 text-gold" />
            <p className="min-w-0 text-sm">
              <span className="block font-semibold text-ink">{`Earn Back your ${streak.current}-day streak`}</span>
              <span className="block text-muted">{`${F.toDo(earnBack.minutesLeft / 60)}${earnBack.needsQuestions ? " with a Questions or Test entry" : ""} by ${F.day(earnBack.until)}`}</span>
            </p>
          </div>
          {canPractise && (
            <TabButton tab="mocks" className={`${JOIN_BUTTON} min-h-11`}>
              Practise now
            </TabButton>
          )}
        </div>
      )}
    </section>
  );
}

const TONE: Record<TopicStatus, { label: string; tone: string }> = {
  weak: { label: "Weak", tone: "text-red-300" },
  middling: { label: "Building", tone: "text-gold" },
  strong: { label: "Strong", tone: "text-emerald-300" },
};

const SIGNAL: Record<Signal, { label: string; tone: string }> = {
  on_track: { label: "On track", tone: F.BAND.on_track.tone },
  slipping: { label: "Slightly behind", tone: F.BAND.slipping.tone },
  at_risk: { label: "Behind", tone: F.BAND.at_risk.tone },
};

/** Three signals at the top of the card: hours pace (today, week, total), plan position and 7-day accuracy. */
function StatusPanel({ progress, entries, planItems }: { progress: StudentProgress; entries: LogEntry[]; planItems: readonly { dueOn: string | null; status: string }[] | null }) {
  const pace = StudyStatus.pace(progress);
  const position = planItems && planItems.length > 0 ? StudyStatus.position(planItems, progress.today) : null;
  const accuracy = StudyStatus.accuracy(entries, progress.today);
  const paceRow = (label: string, p: Pace) => (
    <span className="flex justify-between gap-3">
      <span className="text-muted">{label}</span>
      <span className={`tabular-nums ${p.signal ? SIGNAL[p.signal].tone : "text-muted"}`}>{`${F.hours(p.done)} of ${F.hours(p.planned)}`}</span>
    </span>
  );
  return (
    <dl className="mt-4 grid gap-3 sm:grid-cols-3">
      <SignalCard label="Hours pace" signal={pace.total.signal}>
        {paceRow("Today", pace.today)}
        {paceRow("This week", pace.week)}
        {paceRow("Total", pace.total)}
      </SignalCard>
      <SignalCard label="Plan position" signal={position && StudyStatus.positionSignal(position)}>
        {!position ? "No plan yet" : position.kind === "on" ? "On plan" : `${position.kind === "behind" ? "Behind" : "Ahead"} by ${F.count(position.days, "day")}`}
      </SignalCard>
      <SignalCard label="Accuracy, 7 days" signal={accuracy.signal}>
        {accuracy.share === null ? "No questions this week" : `${Math.round(accuracy.share * 100)}% · ${accuracy.correct} of ${accuracy.attempted}`}
      </SignalCard>
    </dl>
  );
}

function SignalCard({ label, signal, children }: { label: string; signal: Signal | null; children: ReactNode }) {
  return (
    <div className="grid content-start gap-1 rounded-2xl border border-line p-4 text-sm">
      <dt className=" text-xs text-muted ">{label}</dt>
      <dd className={`text-lg font-semibold ${signal ? SIGNAL[signal].tone : "text-muted"}`}>{signal ? SIGNAL[signal].label : "Not yet"}</dd>
      <dd className="grid gap-0.5">{children}</dd>
    </div>
  );
}

/** Accuracy by module (red under 70% or confidence 1–2), the weak ones worst first, each with its error log. */
function ModuleAccuracy({ rows, mockErrors }: { rows: ReturnType<typeof TopicAccuracy.rows>; mockErrors: { date: string; note: string }[] }) {
  const weak = TopicAccuracy.weak(rows);
  return (
    <div className="mt-6 grid gap-5 border-t border-line pt-5 empty:hidden">
      {weak.length > 0 && (
        <div>
          <h3 className=" text-xs text-muted ">Weak topics</h3>
          <ol className="mt-2 grid gap-1 text-sm">
            {weak.map((r) => (
              <li key={r.topic} className="flex items-baseline gap-3">
                <span className="min-w-0 flex-1 truncate">{r.topic}</span>
                <span className="shrink-0 text-muted tabular-nums">{r.confidence ? `Conf ${r.confidence}` : ""}</span>
                <span className="w-12 shrink-0 text-right font-mono font-bold text-red-300 tabular-nums">{r.accuracy === null ? "–" : `${Math.round(r.accuracy * 100)}%`}</span>
              </li>
            ))}
          </ol>
        </div>
      )}
      {(rows.length > 0 || mockErrors.length > 0) && (
        <div>
          <h3 className=" text-xs text-muted ">Accuracy by module</h3>
          <ul className="mt-2 divide-y divide-line text-sm">
            {rows.map((r) => (
              <li key={r.topic}>
                <details className="group">
                  <summary className="flex min-h-11 cursor-pointer list-none items-center gap-3 py-1">
                    <span className={`w-16 shrink-0 font-semibold ${TONE[r.status].tone}`}>{TONE[r.status].label}</span>
                    <span className="min-w-0 flex-1 truncate">{r.topic}</span>
                    <span className="shrink-0 text-muted tabular-nums">{r.confidence ? `Conf ${r.confidence}` : ""}</span>
                    <span className={`w-20 shrink-0 text-right font-mono font-bold tabular-nums ${TONE[r.status].tone}`}>
                      {r.accuracy === null ? "–" : `${Math.round(r.accuracy * 100)}%`}
                    </span>
                  </summary>
                  <ErrorList attempted={r.attempted} correct={r.correct} errors={r.errors} />
                </details>
              </li>
            ))}
            {mockErrors.length > 0 && (
              <li>
                <details>
                  <summary className="flex min-h-11 cursor-pointer list-none items-center gap-3 py-1">
                    <span className="min-w-0 flex-1">Mock errors</span>
                    <span className="shrink-0 text-muted tabular-nums">{mockErrors.length}</span>
                  </summary>
                  <ErrorList errors={mockErrors} />
                </details>
              </li>
            )}
          </ul>
        </div>
      )}
    </div>
  );
}

function ErrorList({ attempted, correct, errors }: { attempted?: number; correct?: number; errors: { date: string; note: string }[] }) {
  return (
    <ul className="grid gap-1 pb-3 pl-3 text-muted">
      {attempted ? <li className="tabular-nums">{`${correct} of ${attempted} correct`}</li> : null}
      {errors.map((e, i) => (
        <li key={i}>
          <span className="tabular-nums">{F.day(e.date)}</span>
          {` · ${e.note}`}
        </li>
      ))}
    </ul>
  );
}

/** The loop's reference figures and badges: the Study plan's side panel. */
export function StudyDetails({ progress }: { progress: StudentProgress }) {
  const { goal, plan, streak, chapters } = progress;
  return (
    <section aria-labelledby="study-details-heading" className="rounded-3xl border border-ink/10 bg-canvas/70 p-6 backdrop-blur-md">
      <h2 id="study-details-heading" className=" text-xs text-muted ">
        Progress
      </h2>
      <dl className="mt-3 divide-y divide-line">
        {plan.perDay !== null && (
          <Row icon={ChartLine} label="Needed a study day">
            <span className={plan.overCapacity ? "text-gold underline decoration-dashed underline-offset-4" : ""}>
              {plan.overCapacity ? `${F.hours(plan.perDay)}, above your ${F.hours(goal.hoursPerDay)}` : F.hours(plan.perDay)}
            </span>
          </Row>
        )}
        {chapters.total > 0 && <Row icon={BookOpen} label="Chapters practised">{`${chapters.touched} of ${chapters.total}`}</Row>}
        {!goal.selfStudy && (
          <Row icon={ClipboardCheck} label="Accuracy, 14 days">
            {F.percent(progress.accuracy)}
          </Row>
        )}
        <Row icon={Flame} label="Best streak">{F.count(streak.best, "day")}</Row>
        <Row icon={Snowflake} label="Freezes this month">{`${streak.freezesLeft} of ${StreakEngine.FREEZES_A_MONTH} left`}</Row>
        <Row icon={Bell} label="Reminders">{goal.reminders ? "On" : "Off"}</Row>
      </dl>
      <ul aria-label="Streak badges" className="mt-4 flex flex-wrap gap-2 text-xs">
        {streak.perfect && (
          <li className="inline-flex items-center gap-1.5 rounded-full border border-gold px-3 py-1 font-semibold text-gold">
            <ShieldCheck aria-hidden strokeWidth={1.75} className="size-4" />
            Perfect streak
          </li>
        )}
        {StreakEngine.MILESTONES.map((m) => {
          const reached = streak.best >= m;
          return (
            <li key={m} className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 ${reached ? "border-emerald-400 text-emerald-300" : "border-line text-muted"}`}>
              {reached && <Check aria-hidden strokeWidth={1.75} className="size-4" />}
              {m} days
              <span className="sr-only">{reached ? "reached" : "not yet reached"}</span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function Row({ icon: Icon, label, children }: { icon: LucideIcon; label: string; children: ReactNode }) {
  return (
    <div className="flex min-h-12 items-center gap-3 py-2 text-sm">
      <Icon aria-hidden strokeWidth={1.75} className="size-5 shrink-0 text-quant" />
      <dt className="text-muted">{label}</dt>
      <dd className="ml-auto min-w-0 text-right font-medium text-ink tabular-nums">{children}</dd>
    </div>
  );
}
