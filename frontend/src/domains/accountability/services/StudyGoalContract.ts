import { ZonedCalendar } from "@/domains/booking/services/ZonedCalendar";
import { QuestionTaxonomy } from "@/domains/questions/services/QuestionTaxonomy";

import type { GoalInput, GoalLevel, GoalOption, LogInput, StudyKind, TopicScore } from "../types";

type Parsed<T> = { ok: true; value: T } | { ok: false; error: string };

/** The student's two forms, checked. Server actions are public endpoints: nothing here trusts the browser. */
export class StudyGoalContract {
  /** What the log form offers (079). The older kinds still label old entries. */
  static readonly KINDS: readonly StudyKind[] = ["reading", "masterclass", "questions", "test", "mock", "review"];
  /** Kinds that take questions attempted and correct; a mock takes them by module instead. */
  static readonly SCORED: readonly StudyKind[] = ["questions", "test", "eoc"];
  static readonly KIND_LABEL: Record<StudyKind, string> = {
    reading: "Reading",
    masterclass: "Masterclass",
    questions: "Questions",
    test: "Test",
    review: "Review",
    video: "Video lecture",
    lecture: "Online lecture",
    eoc: "EOC questions",
    revision: "Revision",
    mock: "Mock",
    other: "Other",
  };
  /** A syllabus reading id's shape (Curriculum.READING_ID's): "L2.2027.19", "L3.2027.4". */
  static readonly READING_ID = /^L[23]\.\d{4}\.\d{1,2}$/;
  /** A level without a course of ours: self-study, picked by name. */
  static readonly SELF_STUDY: Readonly<Record<1 | 2 | 3, string>> = { 1: "CFA Level I", 2: "CFA Level II", 3: "CFA Level III" };
  /** CFA Level III's volumes; Levels I and II use the question bank's ten topic areas. */
  static readonly LEVEL_III_MODULES = [
    "Asset Allocation",
    "Portfolio Construction",
    "Performance Measurement",
    "Derivatives and Risk Management",
    "Ethical and Professional Standards",
    "Portfolio Management Pathway",
    "Private Markets Pathway",
    "Private Wealth Pathway",
  ] as const;
  static readonly MAX_QUESTIONS = 1000;
  static readonly MAX_ERROR = 200;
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
  static modules(level: GoalLevel): readonly string[] {
    return level === 3 ? StudyGoalContract.LEVEL_III_MODULES : QuestionTaxonomy.topicsFor(level).map((t) => t.name);
  }

  /** Attempted and correct as a pair: both blank is null, otherwise whole numbers with correct ≤ attempted. */
  private static score(attemptedRaw: string, correctRaw: string): Parsed<{ attempted: number; correct: number } | null> {
    if (attemptedRaw === "" && correctRaw === "") return { ok: true, value: null };
    const attempted = StudyGoalContract.number(attemptedRaw);
    const correct = StudyGoalContract.number(correctRaw);
    if (attempted === null || correct === null || !Number.isInteger(attempted) || !Number.isInteger(correct) || attempted < 1 || attempted > StudyGoalContract.MAX_QUESTIONS || correct > attempted)
      return { ok: false, error: `Questions: 1 to ${StudyGoalContract.MAX_QUESTIONS} attempted, and correct no more than attempted.` };
    return { ok: true, value: { attempted, correct } };
  }

  static log(form: FormData, today: string, startedOn: string, level: GoalLevel): Parsed<LogInput> {
    const date = String(form.get("date") ?? "");
    if (!ZonedCalendar.isIsoDate(date) || date > today || date < startedOn) return { ok: false, error: "Pick a day from your start date to today." };
    const minutes = StudyGoalContract.number(String(form.get("minutes") ?? ""));
    if (minutes === null || !Number.isInteger(minutes) || minutes < 1 || minutes > StudyGoalContract.MAX_LOG_MINUTES)
      return { ok: false, error: "Minutes must be 1 to 480." };
    const kind = StudyGoalContract.KINDS.find((k) => k === form.get("kind"));
    if (!kind) return { ok: false, error: "Pick what you studied." };
    const text = (key: string) => String(form.get(key) ?? "").trim();
    const modules = StudyGoalContract.modules(level);

    const errorNote = text("errorNote").replace(/\s+/g, " ") || null;
    if (errorNote && errorNote.length > StudyGoalContract.MAX_ERROR) return { ok: false, error: `Keep the error to ${StudyGoalContract.MAX_ERROR} characters.` };

    if (kind === "mock") {
      const mockScores: TopicScore[] = [];
      for (const [i, topic] of modules.entries()) {
        const s = StudyGoalContract.score(text(`attempted${i}`), text(`correct${i}`));
        if (!s.ok) return { ok: false, error: `${topic}: ${s.error}` };
        if (s.value) mockScores.push({ topic, ...s.value });
      }
      if (mockScores.length === 0) return { ok: false, error: "Enter the score for at least one module." };
      const finishedAt = text("finishedAt") || null;
      if (finishedAt && !/^([01]\d|2[0-3]):[0-5]\d$/.test(finishedAt)) return { ok: false, error: "Enter the time you finished." };
      const attempted = mockScores.reduce((n, s) => n + s.attempted, 0);
      const correct = mockScores.reduce((n, s) => n + s.correct, 0);
      return { ok: true, value: { date, minutes, kind, topic: null, readingId: null, attempted, correct, confidence: null, errorNote, finishedAt, mockScores } };
    }

    const topic = text("topic");
    if (!modules.includes(topic)) return { ok: false, error: "Pick the module." };
    // Optional, Levels II and III: the syllabus reading the timer was started on, of the goal's own level. Its fit to
    // the module is checked by logStudyTime against the curriculum (server side: the syllabus stays out of the bundle).
    const reading = text("readingId");
    const readingId = StudyGoalContract.READING_ID.test(reading) && reading.startsWith(`L${level}.`) ? reading : null;
    const confidence = StudyGoalContract.number(text("confidence"));
    if (confidence === null || !Number.isInteger(confidence) || confidence < 1 || confidence > 5) return { ok: false, error: "Pick your confidence, 1 to 5." };
    let score: { attempted: number; correct: number } | null = null;
    if (StudyGoalContract.SCORED.includes(kind)) {
      const s = StudyGoalContract.score(text("attempted"), text("correct"));
      if (!s.ok) return s;
      if (!s.value) return { ok: false, error: "Enter questions attempted and correct." };
      score = s.value;
    }
    return { ok: true, value: { date, minutes, kind, topic, readingId, attempted: score?.attempted ?? null, correct: score?.correct ?? null, confidence, errorNote, finishedAt: null, mockScores: null } };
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
