import type { StudyKind } from "../types";
import { StudyGoalContract } from "./StudyGoalContract";

/** A study session on this device, as timestamps (ms), so closing the tab or a sleeping phone never loses time. */
export interface TimerState {
  startedAt: number;
  /** Set while paused. */
  pausedAt: number | null;
  /** Paused time already behind us. */
  pausedMs: number;
  /** The goal for this session, in minutes. */
  targetMin: number;
  /** Last time the student said they're still studying (or started). */
  confirmedAt: number;
  /** Optional, picked at the start: fills in the log form at the end. */
  kind?: StudyKind | null;
  topic?: string | null;
  /** The Level II syllabus reading it was started from ("L2.2027.19"). */
  readingId?: string | null;
}

const MINUTE = 60_000;

/** The study timer's arithmetic, kept pure (and tested) away from the component. */
export class StudyTimerClock {
  /** The log's own cap: a session never counts more than a day can hold. */
  static readonly CAP_MS = StudyGoalContract.MAX_LOG_MINUTES * MINUTE;
  /** Running this long without a word: ask before counting more. */
  static readonly CHECK_IN_MS = 3 * 60 * MINUTE;
  static readonly STEP_MIN = 15;
  /** Running this long since the last start, resume or check-in: time for a short break. */
  static readonly BREAK_MS = 50 * MINUTE;

  static start(now: number, targetMin: number, pick: { kind?: StudyKind | null; topic?: string | null; readingId?: string | null } = {}): TimerState {
    return { startedAt: now, pausedAt: null, pausedMs: 0, targetMin, confirmedAt: now, kind: pick.kind ?? null, topic: pick.topic ?? null, readingId: pick.readingId ?? null };
  }

  static pause(s: TimerState, now: number): TimerState {
    return s.pausedAt === null ? { ...s, pausedAt: now } : s;
  }

  static resume(s: TimerState, now: number): TimerState {
    return s.pausedAt === null ? s : { ...s, pausedMs: s.pausedMs + (now - s.pausedAt), pausedAt: null, confirmedAt: now };
  }

  static elapsedMs(s: TimerState, now: number): number {
    return Math.min(StudyTimerClock.CAP_MS, Math.max(0, (s.pausedAt ?? now) - s.startedAt - s.pausedMs));
  }

  /** Whole minutes for the log: at least 1, never over the cap. */
  static minutes(s: TimerState, now: number): number {
    return Math.max(1, Math.round(StudyTimerClock.elapsedMs(s, now) / MINUTE));
  }

  static capped(s: TimerState, now: number): boolean {
    return StudyTimerClock.elapsedMs(s, now) >= StudyTimerClock.CAP_MS;
  }

  static breakDue(s: TimerState, now: number): boolean {
    return s.pausedAt === null && now - s.confirmedAt >= StudyTimerClock.BREAK_MS;
  }

  static needsCheckIn(s: TimerState, now: number): boolean {
    return s.pausedAt === null && now - s.confirmedAt >= StudyTimerClock.CHECK_IN_MS;
  }

  /** Today's goal: what's left of their hours a day, else a full day's hours; whole quarter hours, 15 min to 8 h. */
  static defaultTarget(leftTodayHours: number, hoursPerDay: number): number {
    const hours = leftTodayHours > 0 ? leftTodayHours : hoursPerDay;
    return StudyTimerClock.clampTarget(Math.round((hours * 60) / StudyTimerClock.STEP_MIN) * StudyTimerClock.STEP_MIN);
  }

  static clampTarget(min: number): number {
    return Math.min(StudyGoalContract.MAX_LOG_MINUTES, Math.max(StudyTimerClock.STEP_MIN, min));
  }

  /** "1:05:09", or "5:09" under an hour. */
  static clock(ms: number): string {
    const total = Math.floor(ms / 1000);
    const h = Math.floor(total / 3600);
    const m = Math.floor((total % 3600) / 60);
    const s = total % 60;
    const two = (n: number) => String(n).padStart(2, "0");
    return h > 0 ? `${h}:${two(m)}:${two(s)}` : `${m}:${two(s)}`;
  }

  /** "2 h 30 min", "45 min", "3 h". */
  static span(min: number): string {
    const h = Math.floor(min / 60);
    const m = Math.round(min % 60);
    return h === 0 ? `${m} min` : m === 0 ? `${h} h` : `${h} h ${m} min`;
  }
}
