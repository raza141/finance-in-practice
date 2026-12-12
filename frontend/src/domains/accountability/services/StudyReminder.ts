import { ZonedCalendar } from "@/domains/booking/services/ZonedCalendar";

import { StreakEngine } from "./StreakEngine";
import { StudyFormat as F } from "./StudyFormat";
import type { StudentProgress } from "./StudyProgress";

export type ReminderNote =
  | { kind: "earn_back"; streak: number; minutes: number; needsQuestions: boolean }
  | { kind: "keep"; streak: number; bar: number }
  | { kind: "start"; bar: number };

export interface Reminder {
  note: ReminderNote;
  /** The student's local day it is for (the dedupe key). */
  day: string;
  /** 22:00 their time: a reminder held up by a sleeping Mac or quiet hours mustn't arrive tomorrow. */
  expiresAt: Date;
}

/**
 * D5: the evening nudge. At most one a day, on a planned study day not yet done, with reminders on, the exam
 * still ahead and their local time between 17:00 and 22:00 (the gateway's 20:00 Dubai check). Pure.
 */
export class StudyReminder {
  static readonly LOCAL = { from: 17, until: 22 } as const;

  static of(p: StudentProgress, now: Date): Reminder | null {
    const { goal, schedule, streak, plan, today } = p;
    if (!goal.live || !goal.reminders || streak.qualifiedToday || !schedule.planned(today)) return null;
    if (plan.daysLeft !== null && plan.daysLeft < 0) return null;
    const [hours, minutes] = new ZonedCalendar(schedule.timeZone).timeOf(now).split(":").map(Number);
    const sinceMidnight = hours * 60 + minutes;
    if (sinceMidnight < StudyReminder.LOCAL.from * 60 || sinceMidnight >= StudyReminder.LOCAL.until * 60) return null;
    const expiresAt = new Date(now.getTime() + (StudyReminder.LOCAL.until * 60 - sinceMidnight) * 60_000);
    const { earnBack } = streak;
    const note: ReminderNote =
      earnBack && earnBack.until === today
        ? { kind: "earn_back", streak: streak.current, minutes: earnBack.minutesLeft, needsQuestions: earnBack.needsQuestions }
        : streak.current > 0
          ? { kind: "keep", streak: streak.current, bar: StreakEngine.barMinutes(goal.hoursPerDay) }
          : { kind: "start", bar: StreakEngine.barMinutes(goal.hoursPerDay) };
    return { note, day: today, expiresAt };
  }

  /** The words, before the greeting and sign-off; `due`: mistakes-notebook questions due today. */
  static text(note: ReminderNote, due = 0): string {
    const extra = due > 0 ? ` ${due} ${due === 1 ? "question in your mistakes notebook is" : "questions in your mistakes notebook are"} due today.` : "";
    return StudyReminder.main(note) + extra;
  }

  private static main(note: ReminderNote): string {
    const withQuestions = " with a Questions or Test entry";
    if (note.kind === "earn_back")
      return `Today is the last day to Earn Back your ${note.streak}-day streak: ${F.toDo(note.minutes / 60)}${note.needsQuestions ? withQuestions : ""}.`;
    const bar = `${F.toDo(note.bar / 60)}${withQuestions}`;
    if (note.kind === "keep") return `Today's study isn't done yet. ${bar} keeps your ${note.streak}-day streak.`;
    return `Today's study isn't done yet. ${bar} starts a streak.`;
  }
}
