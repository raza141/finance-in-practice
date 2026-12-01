import { ZonedCalendar } from "@/domains/booking/services/ZonedCalendar";

import type { DayTotal } from "../types";
import type { StudySchedule } from "./StudySchedule";

export interface EarnBack {
  /** The missed day it would restore. */
  missed: string;
  /** Last local day of the 48 hours. */
  until: string;
  minutesLeft: number;
  /** No questions yet in the window: one Questions, Test or Mock entry (or questions on the site) is also needed. */
  needsQuestions: boolean;
}

export interface StreakState {
  current: number;
  best: number;
  /** No freeze and no Earn Back in the current streak. */
  perfect: boolean;
  freezesLeft: number;
  /** The oldest open Earn Back; the streak is kept while it's open. */
  earnBack: EarnBack | null;
  qualifiedToday: boolean;
  /** Planned days missed in a row up to yesterday, frozen ones included. */
  missedRun: number;
  /** The missed day each lost streak broke on. */
  breaks: string[];
}

/**
 * F3 + F4: streak, freezes and Earn Back, worked out from daily totals every time, so nothing is stored and no
 * midnight job runs. Dates are the student's local days. Pure.
 *
 * - A day counts with the student's hours a day (at most the log's 8 h) and some questions: a Questions, Test or Mock
 *   entry, or questions on the site. Days before RULE_FROM keep the old bar, 20 questions or 45 minutes, so history
 *   doesn't change under anyone. Today, unfinished, never breaks anything.
 * - Rest days neither count nor break; studying on one counts.
 * - A missed planned day takes one of the month's two freezes (no rollover), only while there's a streak to keep.
 * - With none left, Earn Back runs for the next two local days: twice the bar in minutes, with some questions, restores it.
 *   Work that restored one day can't restore another; those days still count for themselves.
 * - Frozen and restored days keep the streak without adding to it.
 */
export class StreakEngine {
  /** The bar before RULE_FROM. */
  static readonly OLD_BAR = { questions: 20, minutes: 45 } as const;
  /** The first day judged by hours a day plus questions. */
  static readonly RULE_FROM = "2026-12-02";
  static readonly MAX_BAR_MINUTES = 480;
  static readonly FREEZES_A_MONTH = 2;
  static readonly EARN_BACK = { multiple: 2, days: 2 } as const;
  static readonly MILESTONES = [7, 30, 100, 365] as const;

  /** The day's bar in minutes: hours a day, capped at what the log takes in a day. */
  static barMinutes(hoursPerDay: number): number {
    return Math.min(StreakEngine.MAX_BAR_MINUTES, Math.round(hoursPerDay * 60));
  }

  static qualifies(day: Pick<DayTotal, "date" | "questions" | "minutes" | "scored"> | undefined, barMinutes: number): boolean {
    if (!day) return false;
    if (day.date < StreakEngine.RULE_FROM) return day.questions >= StreakEngine.OLD_BAR.questions || day.minutes >= StreakEngine.OLD_BAR.minutes;
    return day.minutes >= barMinutes && (day.scored > 0 || day.questions > 0);
  }

  static nextMilestone(current: number): number | null {
    return StreakEngine.MILESTONES.find((m) => m > current) ?? null;
  }

  /** `trackedFrom`: when the plan was made; missed days before it are never flagged. */
  static state(input: { days: readonly DayTotal[]; schedule: StudySchedule; today: string; trackedFrom: string; barMinutes: number }): StreakState {
    const { schedule, today, trackedFrom, barMinutes } = input;
    const { EARN_BACK } = StreakEngine;
    const qualifies = (day: DayTotal | undefined) => StreakEngine.qualifies(day, barMinutes);
    const next = (date: string) => ZonedCalendar.addDays(date, 1);
    const byDay = new Map(input.days.map((d) => [d.date, d]));
    const qualified = input.days.filter((d) => d.date <= today && qualifies(d)).map((d) => d.date);
    const first = [trackedFrom, ...qualified].reduce((a, b) => (a < b ? a : b));
    const month = today.slice(0, 7);
    const used = new Map<string, number>();
    const breaks: string[] = [];
    let current = 0;
    let best = 0;
    let perfect = true;
    let missedRun = 0;
    let earnBack: EarnBack | null = null;
    /** The last day whose work an Earn Back has used. */
    let spentThrough = "";

    for (let day = first; day <= today; day = next(day)) {
      if (qualifies(byDay.get(day))) {
        if (current === 0) perfect = true;
        current++;
        missedRun = 0;
        // A streak held open by an Earn Back isn't a record until it's restored.
        if (!earnBack) best = Math.max(best, current);
        continue;
      }
      if (day === today || !schedule.planned(day)) continue;
      if (day >= trackedFrom) missedRun++;
      if (current === 0) continue;

      const frozen = used.get(day.slice(0, 7)) ?? 0;
      if (frozen < StreakEngine.FREEZES_A_MONTH) {
        used.set(day.slice(0, 7), frozen + 1);
        perfect = false;
        continue;
      }

      const until = ZonedCalendar.addDays(day, EARN_BACK.days);
      const needed = barMinutes * EARN_BACK.multiple;
      let questions = false;
      let minutes = 0;
      let restoredOn = "";
      for (let d = next(day); d <= until && d <= today; d = next(d)) {
        if (d <= spentThrough) continue;
        questions ||= (byDay.get(d)?.questions ?? 0) > 0 || (byDay.get(d)?.scored ?? 0) > 0;
        minutes += byDay.get(d)?.minutes ?? 0;
        if (questions && minutes >= needed) {
          restoredOn = d;
          break;
        }
      }
      if (restoredOn) {
        spentThrough = restoredOn;
        perfect = false;
      } else if (until >= today) {
        perfect = false;
        earnBack ??= {
          missed: day,
          until,
          minutesLeft: Math.max(0, Math.ceil(needed - minutes)),
          needsQuestions: !questions,
        };
      } else {
        breaks.push(day);
        current = 0;
      }
    }

    return {
      current,
      best,
      perfect: current > 0 && perfect,
      freezesLeft: StreakEngine.FREEZES_A_MONTH - (used.get(month) ?? 0),
      earnBack,
      qualifiedToday: qualifies(byDay.get(today)),
      missedRun,
      breaks,
    };
  }
}
