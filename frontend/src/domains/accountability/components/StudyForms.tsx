"use client";

import { startTransition, useActionState, useEffect, useState, useSyncExternalStore, type FormEvent, type ReactNode } from "react";

import { ZonedCalendar } from "@/domains/booking/services/ZonedCalendar";
import { BUTTON, JOIN_BUTTON } from "@/domains/students/components/buttons";

import { logStudyTime, saveStudyGoal } from "../actions/study";
import { StudyGoalContract } from "../services/StudyGoalContract";
import type { FormResult, GoalOption, StudyKind } from "../types";

const LABEL = " text-xs text-muted ";
// Same height whatever the control, 44px for thumbs.
const INPUT = "mt-1.5 block h-11 w-full min-w-0 rounded-lg border border-line bg-surface-raised px-3 text-base text-ink disabled:opacity-60 sm:text-sm";
const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const ALL_DAYS = [1, 2, 3, 4, 5, 6, 7];

const never = () => () => {};
let zones: string[] | undefined;
const browserZones = () => (zones ??= [...new Set([ZonedCalendar.visitorTimeZone(), ...Intl.supportedValuesOf("timeZone")])]);
const NO_ZONES: string[] = [];

function Labelled({ label, children, className = "" }: { label: string; children: ReactNode; className?: string }) {
  return (
    <label className={`block min-w-0 ${className}`}>
      <span className={LABEL}>{label}</span>
      {children}
    </label>
  );
}

function Status({ result }: { result: FormResult }) {
  return (
    <p role="status" className={`text-sm empty:hidden ${result && !result.ok ? "text-red-300" : "text-emerald-300"}`}>
      {result?.message}
    </p>
  );
}

/** Submitted by hand: a form `action` would wipe what they typed when the server refuses it. */
const submit = (send: (data: FormData) => void) => (event: FormEvent<HTMLFormElement>) => {
  event.preventDefault();
  const data = new FormData(event.currentTarget);
  startTransition(() => send(data));
};

export interface GoalDefaults {
  course: string;
  examOn: string | null;
  startedOn: string;
  targetHours: number;
  hoursPerDay: number;
  priorHours: number;
  studyDays: number[];
  timeZone: string;
  reminders: boolean;
}

/** F1's onboarding, and editing it later. The time zone starts at the browser's. */
export function StudyGoalForm({ options, saved, today, readOnly }: { options: GoalOption[]; saved: GoalDefaults | null; today: string; readOnly: boolean }) {
  const [result, send, busy] = useActionState(saveStudyGoal, null);
  const [course, setCourse] = useState(saved?.course ?? options[0].course);
  const [pickedZone, setPickedZone] = useState(saved?.timeZone ?? "");
  const allZones = useSyncExternalStore(never, browserZones, () => NO_ZONES);
  const zone = pickedZone || allZones[0] || "Asia/Dubai";
  const batchExam = options.find((o) => o.course === course)?.examOn ?? null;

  return (
    <form action={send} onSubmit={submit(send)}>
      <fieldset disabled={readOnly || busy} className="grid min-w-0 grid-cols-1 gap-4 sm:grid-cols-2">
        <Labelled label="CFA level">
          <select name="course" value={course} onChange={(e) => setCourse(e.target.value)} className={INPUT}>
            {options.map((o) => (
              <option key={o.course} value={o.course}>
                {o.course}
              </option>
            ))}
          </select>
        </Labelled>
        {batchExam ? (
          <Labelled label="Exam date">
            <input key="batch" type="date" value={batchExam} disabled readOnly className={INPUT} />
          </Labelled>
        ) : (
          <Labelled label="Exam date">
            <input key="typed" name="examOn" type="date" required min={ZonedCalendar.addDays(today, 1)} defaultValue={saved?.examOn ?? ""} className={INPUT} />
          </Labelled>
        )}
        <Labelled label="Started studying">
          {/* A day's slack: the browser's today can be ahead of the server's guess. The action checks it exactly. */}
          <input name="startedOn" type="date" required max={ZonedCalendar.addDays(today, 1)} defaultValue={saved?.startedOn ?? today} className={INPUT} />
        </Labelled>
        <Labelled label="Hours studied elsewhere">
          <input name="priorHours" type="number" inputMode="decimal" min={0} max={2000} step="any" defaultValue={saved?.priorHours ?? 0} className={INPUT} />
        </Labelled>
        <Labelled label="Target hours">
          <input
            name="targetHours"
            type="number"
            inputMode="numeric"
            required
            min={20}
            max={2000}
            defaultValue={saved?.targetHours ?? StudyGoalContract.DEFAULT_TARGET}
            className={INPUT}
          />
        </Labelled>
        <Labelled label="Hours a day">
          <input
            name="hoursPerDay"
            type="number"
            inputMode="decimal"
            required
            min={0.5}
            max={16}
            step={0.1}
            defaultValue={saved?.hoursPerDay ?? 2}
            className={INPUT}
          />
        </Labelled>
        <fieldset className="min-w-0 sm:col-span-2">
          <legend className={LABEL}>Study days</legend>
          <div className="mt-1.5 grid grid-cols-4 gap-2 sm:grid-cols-7">
            {ALL_DAYS.map((day) => (
              <label
                key={day}
                className="flex min-h-11 cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-line text-sm text-muted has-checked:border-quant has-checked:text-quant has-focus-visible:outline-2 has-focus-visible:outline-quant"
              >
                <input type="checkbox" name="studyDays" value={day} defaultChecked={(saved?.studyDays ?? ALL_DAYS).includes(day)} className="accent-quant" />
                {WEEKDAYS[day - 1]}
              </label>
            ))}
          </div>
        </fieldset>
        <Labelled label="Time zone" className="sm:col-span-2">
          <select name="timeZone" value={zone} onChange={(e) => setPickedZone(e.target.value)} className={INPUT}>
            {(allZones.includes(zone) ? allZones : [zone, ...allZones]).map((z) => (
              <option key={z} value={z}>
                {z.replaceAll("_", " ")}
              </option>
            ))}
          </select>
        </Labelled>
        <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm text-ink sm:col-span-2">
          <input type="checkbox" name="reminders" defaultChecked={saved?.reminders ?? true} className="size-5 accent-quant" />
          WhatsApp reminder at 20:00 on a study day not yet done
        </label>
        <div className="flex flex-wrap items-center gap-3 sm:col-span-2">
          <button type="submit" className={`${saved ? BUTTON : JOIN_BUTTON} min-h-11 disabled:opacity-50`}>
            {busy ? "Saving…" : saved ? "Save" : "Set my study goal"}
          </button>
          <Status result={result} />
        </div>
      </fieldset>
    </form>
  );
}

/** Live accuracy beside attempted/correct: the number that predicts the result. */
function Accuracy({ attempted, correct }: { attempted: string; correct: string }) {
  const a = Number(attempted);
  const c = Number(correct);
  const share = a > 0 && c >= 0 && c <= a ? Math.round((c / a) * 100) : null;
  return (
    <p className="mt-1.5 flex h-11 items-center font-mono text-lg font-bold tabular-nums" aria-live="polite">
      {share === null ? "–" : `${share}%`}
    </p>
  );
}

/** Attempted, correct and accuracy for one module; `suffix` names the fields (a mock has one set per module). */
function Score({ suffix = "" }: { suffix?: string }) {
  const [attempted, setAttempted] = useState("");
  const [correct, setCorrect] = useState("");
  const number = {
    type: "number",
    inputMode: "numeric",
    min: 0,
    max: StudyGoalContract.MAX_QUESTIONS,
    className: INPUT,
  } as const;
  return (
    <>
      <Labelled label="Attempted">
        <input name={`attempted${suffix}`} {...number} min={1} value={attempted} onChange={(e) => setAttempted(e.target.value)} />
      </Labelled>
      <Labelled label="Correct">
        <input
          name={`correct${suffix}`}
          {...number}
          max={attempted || StudyGoalContract.MAX_QUESTIONS}
          value={correct}
          onChange={(e) => setCorrect(e.target.value)}
        />
      </Labelled>
      <div className="min-w-0">
        <span className={LABEL}>Accuracy</span>
        <Accuracy attempted={attempted} correct={correct} />
      </div>
    </>
  );
}

/** Study done away from the portal's questions, on any day since the goal started: time, module, score, confidence and the biggest error. */
export function StudyLogForm({
  today,
  startedOn,
  modules,
  readOnly,
  defaultMinutes = 45,
  defaultKind = "reading",
  defaultTopic = "",
  defaultReading,
  onLogged,
}: {
  today: string;
  startedOn: string;
  modules: readonly string[];
  readOnly: boolean;
  /** The study timer fills this in with the session's minutes. */
  defaultMinutes?: number;
  /** What the timer was started on, if they picked it. */
  defaultKind?: StudyKind;
  defaultTopic?: string;
  /** The syllabus reading the timer was started from; the server drops it if the module no longer matches. */
  defaultReading?: string;
  /** Called once the entry is saved (the timer then clears its session). */
  onLogged?: () => void;
}) {
  const [result, send, busy] = useActionState(logStudyTime, null);
  useEffect(() => {
    if (result?.ok) onLogged?.();
  }, [result, onLogged]);
  const [kind, setKind] = useState<StudyKind>(defaultKind);
  const mock = kind === "mock";
  return (
    <form action={send} onSubmit={submit(send)}>
      <fieldset disabled={readOnly || busy} className="grid min-w-0 grid-cols-2 items-end gap-3 sm:grid-cols-3">
        <Labelled label="Day">
          <input name="date" type="date" required min={startedOn} max={today} defaultValue={today} key={today} className={INPUT} />
        </Labelled>
        <Labelled label="Minutes">
          <input
            name="minutes"
            type="number"
            inputMode="numeric"
            required
            min={1}
            max={StudyGoalContract.MAX_LOG_MINUTES}
            defaultValue={defaultMinutes}
            key={defaultMinutes}
            className={INPUT}
          />
        </Labelled>
        <Labelled label="Type">
          <select name="kind" value={kind} onChange={(e) => setKind(e.target.value as StudyKind)} className={INPUT}>
            {StudyGoalContract.KINDS.map((k) => (
              <option key={k} value={k}>
                {StudyGoalContract.KIND_LABEL[k]}
              </option>
            ))}
          </select>
        </Labelled>
        {mock ? (
          <>
            <Labelled label="Finished at">
              <input name="finishedAt" type="time" className={INPUT} />
            </Labelled>
            <fieldset className="col-span-full grid min-w-0 gap-3">
              <legend className={LABEL}>Score by module</legend>
              {modules.map((m, i) => (
                <div key={m} className="grid min-w-0 grid-cols-3 items-end gap-3 border-t border-line pt-3">
                  <p className="col-span-full text-sm text-ink">{m}</p>
                  <Score suffix={String(i)} />
                </div>
              ))}
            </fieldset>
          </>
        ) : (
          <>
            {defaultReading && <input type="hidden" name="readingId" value={defaultReading} />}
            <Labelled label="Module" className="col-span-2">
              <select name="topic" required defaultValue={modules.includes(defaultTopic) ? defaultTopic : ""} className={INPUT}>
                <option value="" disabled>
                  Pick a module
                </option>
                {modules.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </Labelled>
            <Labelled label="Confidence">
              <select name="confidence" required defaultValue="" className={INPUT}>
                <option value="" disabled>
                  1–5
                </option>
                {[1, 2, 3, 4, 5].map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </select>
            </Labelled>
            {StudyGoalContract.SCORED.includes(kind) && (
              <div className="col-span-full grid min-w-0 grid-cols-3 items-end gap-3">
                <Score />
              </div>
            )}
          </>
        )}
        <Labelled label="Biggest error" className="col-span-full">
          <input name="errorNote" maxLength={StudyGoalContract.MAX_ERROR} className={INPUT} />
        </Labelled>
        <button type="submit" className={`${BUTTON} h-11 disabled:opacity-50`}>
          {busy ? "Saving…" : "Log"}
        </button>
        <div className="col-span-full">
          <Status result={result} />
        </div>
      </fieldset>
    </form>
  );
}
