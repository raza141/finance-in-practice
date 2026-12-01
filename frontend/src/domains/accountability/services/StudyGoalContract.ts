import { ZonedCalendar } from "@/domains/booking/services/ZonedCalendar";

import type { GoalInput, GoalOption, StudyKind } from "../types";

type Parsed<T> = { ok: true; value: T } | { ok: false; error: string };

/** The student's two forms, checked. Server actions are public endpoints: nothing here trusts the browser. */
export class StudyGoalContract {
  static readonly KINDS: readonly StudyKind[] = ["reading", "video", "lecture", "eoc", "revision", "mock", "other"];
  static readonly KIND_LABEL: Record<StudyKind, string> = {
    reading: "Reading",
    video: "Video lecture",
    lecture: "Online lecture",
    eoc: "EOC questions",
    revision: "Revision",
    mock: "Mock (outside the site)",
    other: "Other",
  };
  /** A level without a course of ours: self-study, picked by name. */
  static readonly SELF_STUDY: Readonly<Record<1 | 2 | 3, string>> = { 1: "CFA Level I", 2: "CFA Level II", 3: "CFA Level III" };
  /** A log entry made up to this many days after its day still counts towards that day's streak. */
  static readonly LATE_DAYS = 2;
  static readonly DEFAULT_TARGET = 300;
  static readonly MAX_LOG_MINUTES = 480;
  /** Within the 077 CHECKs, and no plan so long that counting its days gets slow. */
  static readonly MAX_PLAN_DAYS = 1100;

  static goal(form: FormData, options: readonly GoalOption[], now: Date = new Date()): Parsed<GoalInput> {
    const text = (key: string) => String(form.get(key) ?? "").trim();
    const option = options.find((o) => o.course === text("course"));
    if (!option) return { ok: false, error: "Pick your CFA level." };
    const timeZone = text("timeZone");
    if (!ZonedCalendar.isValidTimeZone(timeZone)) return { ok: false, error: "Pick your time zone." };
    const today = new ZonedCalendar(timeZone).today(now);

    const startedOn = text("startedOn");
    if (!ZonedCalendar.isIsoDate(startedOn) || startedOn > today || ZonedCalendar.daysBetween(startedOn, today) > StudyGoalContract.MAX_PLAN_DAYS)
      return { ok: false, error: "Enter the day you started studying." };

    // A batch's date always wins, so a typed one is never stored beside it.
    const examOn = option.examOn ? null : text("examOn");
    if (examOn !== null && (!ZonedCalendar.isIsoDate(examOn) || examOn <= today || ZonedCalendar.daysBetween(today, examOn) > StudyGoalContract.MAX_PLAN_DAYS))
      return { ok: false, error: "Enter a future exam date." };

    const target = StudyGoalContract.number(text("targetHours"));
    if (target === null || !Number.isInteger(target) || target < 20 || target > 2000) return { ok: false, error: "Target hours must be 20 to 2,000." };
    const perDay = StudyGoalContract.number(text("hoursPerDay"));
    if (perDay === null || perDay < 0.5 || perDay > 16) return { ok: false, error: "Hours a day must be 0.5 to 16." };
    const reminders = form.get("reminders") === "on";
    const prior = text("priorHours") === "" ? 0 : StudyGoalContract.number(text("priorHours"));
    if (prior === null || prior < 0 || prior > 2000) return { ok: false, error: "Hours already studied must be 0 to 2,000." };

    const studyDays = [...new Set(form.getAll("studyDays").map(Number))].sort((a, b) => a - b);
    if (studyDays.length === 0 || studyDays.some((d) => !Number.isInteger(d) || d < 1 || d > 7)) return { ok: false, error: "Pick at least one study day." };

    return {
      ok: true,
      value: {
        course: option.course,
        examOn,
        startedOn,
        targetHours: target,
        hoursPerDay: Math.round(perDay * 10) / 10,
        priorMinutes: Math.round(prior * 60),
        studyDays,
        timeZone,
        reminders,
      },
    };
  }

  /**
   * Any day from the goal's start (earlier time is in its hours already studied) to today. Hours always count;
   * the streak only takes an entry made within LATE_DAYS of its day.
   */
  static log(form: FormData, today: string, startedOn: string): Parsed<{ date: string; minutes: number; kind: StudyKind }> {
    const date = String(form.get("date") ?? "");
    if (!ZonedCalendar.isIsoDate(date) || date > today || date < startedOn) return { ok: false, error: "Pick a day from your start date to today." };
    const minutes = StudyGoalContract.number(String(form.get("minutes") ?? ""));
    if (minutes === null || !Number.isInteger(minutes) || minutes < 1 || minutes > StudyGoalContract.MAX_LOG_MINUTES)
      return { ok: false, error: "Minutes must be 1 to 480." };
    const kind = StudyGoalContract.KINDS.find((k) => k === form.get("kind"));
    if (!kind) return { ok: false, error: "Pick what you studied." };
    return { ok: true, value: { date, minutes, kind } };
  }

  /** Whether a late entry for `date`, made on `today`, still counts towards that day's streak. */
  static countsForStreak(date: string, today: string): boolean {
    return ZonedCalendar.daysBetween(date, today) <= StudyGoalContract.LATE_DAYS;
  }

  /** The student's open courses, then a self-study entry for each level none of them covers. */
  static withSelfStudy(open: readonly GoalOption[]): GoalOption[] {
    const covered = new Set(open.map((o) => o.level));
    const self = ([1, 2, 3] as const).filter((level) => !covered.has(level)).map((level) => ({ course: StudyGoalContract.SELF_STUDY[level], level, examOn: null }));
    return [...open, ...self];
  }

  static isSelfStudy(course: string): boolean {
    return Object.values(StudyGoalContract.SELF_STUDY).includes(course);
  }

  private static number(raw: string): number | null {
    return /^\d{1,5}(\.\d{1,2})?$/.test(raw) ? Number(raw) : null;
  }
}
