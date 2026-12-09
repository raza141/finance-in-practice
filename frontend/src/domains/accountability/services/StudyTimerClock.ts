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
  /** When this stretch of study began (start or last resume): the break clock counts from here. */
  runFrom?: number;
  /** Set while on a planned break: when it ends. */
  breakUntil?: number | null;
}

const MINUTE = 60_000;

/** The study timer's arithmetic, kept pure (and tested) away from the component. */
export class StudyTimerClock {
  /** The log's own cap: a session never counts more than a day can hold. */
  static readonly CAP_MS = StudyGoalContract.MAX_LOG_MINUTES * MINUTE;
  /** Running this long without a word: ask before counting more. */
  static readonly CHECK_IN_MS = 3 * 60 * MINUTE;
  static readonly STEP_MIN = 15;
  /** Planned breaks: study this long, then rest this long. Every 0 = off. Kept on the device. */
  static readonly BREAK_DEFAULT = { everyMin: 60, lenMin: 15 };
  static readonly BREAK_EVERY = { min: 30, max: 180, step: 15 };
  static readonly BREAK_LEN = { min: 5, max: 30, step: 5 };
  /** The clock warns for this long before a break. */
  static readonly WARN_MS = MINUTE;

  static start(now: number, targetMin: number, pick: { kind?: StudyKind | null; topic?: string | null; readingId?: string | null } = {}): TimerState {
    return { startedAt: now, pausedAt: null, pausedMs: 0, targetMin, confirmedAt: now, runFrom: now, breakUntil: null, kind: pick.kind ?? null, topic: pick.topic ?? null, readingId: pick.readingId ?? null };
  }

  static pause(s: TimerState, now: number): TimerState {
    return s.pausedAt === null ? { ...s, pausedAt: now } : s;
  }

  static resume(s: TimerState, now: number): TimerState {
    return s.pausedAt === null ? s : { ...s, pausedMs: s.pausedMs + (now - s.pausedAt), pausedAt: null, confirmedAt: now, runFrom: now, breakUntil: null };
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

  /** How long this stretch has run since the start or the last resume (0 while paused). */
  static stretchMs(s: TimerState, now: number): number {
    return s.pausedAt === null ? Math.max(0, now - (s.runFrom ?? s.confirmedAt)) : 0;
  }

  /** Time left before the planned break, or null when breaks are off or the clock isn't running. */
  static untilBreakMs(s: TimerState, now: number, everyMin: number): number | null {
    if (!everyMin || s.pausedAt !== null) return null;
    return Math.max(0, everyMin * MINUTE - StudyTimerClock.stretchMs(s, now));
  }

  /** The break starts exactly when the stretch reaches its length, however late the tick that notices it. */
  static takeBreak(s: TimerState, everyMin: number, lenMin: number): TimerState {
    const at = (s.runFrom ?? s.confirmedAt) + everyMin * MINUTE;
    return { ...StudyTimerClock.pause(s, at), breakUntil: at + lenMin * MINUTE };
  }

  static onBreak(s: TimerState): boolean {
    return s.pausedAt !== null && s.breakUntil != null;
  }

  static breakLeftMs(s: TimerState, now: number): number {
    return s.breakUntil == null ? 0 : Math.max(0, s.breakUntil - now);
  }

  /** −/+ on a break setting: every steps to 0 (off) below its minimum and back. */
  static stepBreak(value: number, step: number, range: { min: number; max: number; step: number }, offAllowed: boolean): number {
    if (offAllowed && value === 0) return step > 0 ? range.min : 0;
    const next = value + step;
    if (offAllowed && next < range.min) return 0;
    return Math.min(range.max, Math.max(range.min, next));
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
