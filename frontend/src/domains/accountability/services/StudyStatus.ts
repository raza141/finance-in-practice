import { ZonedCalendar } from "@/domains/booking/services/ZonedCalendar";

import type { LogEntry } from "../types";
import type { StudentProgress } from "./StudyProgress";
import { TopicAccuracy } from "./TopicAccuracy";

/** on_track / slightly behind / behind, read with StudyFormat.BAND's colours. null: nothing to judge yet. */
export type Signal = "on_track" | "slipping" | "at_risk";

export interface Pace {
  done: number;
  planned: number;
  signal: Signal | null;
}

export type PlanPosition = { kind: "on" } | { kind: "behind" | "ahead"; days: number };

/** The Progress card's three signals: hours pace, plan position and 7-day accuracy. Pure. */
export class StudyStatus {
  /** Share of planned hours done: ≥95% on track, 80–95% slightly behind, under 80% behind. */
  static readonly PACE = { on: 0.95, slipping: 0.8 } as const;
  /** 7-day accuracy: ≥70% on track, 60–70% slightly behind, under 60% behind. */
  static readonly ACCURACY = { on: 0.7, slipping: 0.6 } as const;
  /** Days behind the plan that still count as slightly behind; more is behind. */
  static readonly PLAN_SLIP_DAYS = 2;

  static paceSignal(done: number, planned: number): Signal | null {
    if (planned <= 0) return null;
    const share = done / planned;
    return share >= StudyStatus.PACE.on ? "on_track" : share >= StudyStatus.PACE.slipping ? "slipping" : "at_risk";
  }

  /**
   * Hours logged against hours planned at a fixed rate, target ÷ study days in the plan. Total and week count
   * the study days before today, so an unfinished today never counts against them; today is judged on its own.
   */
  static pace({ goal, plan, schedule, today, week }: Pick<StudentProgress, "goal" | "plan" | "schedule" | "today" | "week">): {
    today: Pace;
    week: Pace;
    total: Pace;
  } {
    const rate = plan.total > 0 ? goal.targetHours / plan.total : 0;
    const monday = TopicAccuracy.weekStart(today);
    const studyDaysInWeek = schedule.count(monday, ZonedCalendar.addDays(monday, 7));
    const weekPlanned = studyDaysInWeek > 0 ? (week.target * schedule.count(monday, today)) / studyDaysInWeek : 0;
    const todayPlanned = plan.restDay ? 0 : rate;
    const totalPlanned = rate * plan.elapsed;
    const pace = (done: number, planned: number): Pace => ({ done, planned, signal: StudyStatus.paceSignal(done, planned) });
    return { today: pace(week.today, todayPlanned), week: pace(week.hours, weekPlanned), total: pace(plan.hoursDone, totalPlanned) };
  }

  /** Behind: the oldest day due before today still not done. Ahead: the furthest day due after today already done. Skipped and undated items don't count. */
  static position(items: readonly { dueOn: string | null; status: string }[], today: string): PlanPosition {
    const dated = items.filter((i): i is { dueOn: string; status: string } => i.dueOn !== null && i.status !== "skipped");
    const overdue = dated
      .filter((i) => i.status === "planned" && i.dueOn < today)
      .map((i) => i.dueOn)
      .sort();
    if (overdue.length) return { kind: "behind", days: ZonedCalendar.daysBetween(overdue[0], today) };
    const ahead = dated
      .filter((i) => i.status === "done" && i.dueOn > today)
      .map((i) => i.dueOn)
      .sort();
    if (ahead.length) return { kind: "ahead", days: ZonedCalendar.daysBetween(today, ahead.at(-1)!) };
    return { kind: "on" };
  }

  static positionSignal(p: PlanPosition): Signal {
    return p.kind !== "behind" ? "on_track" : p.days <= StudyStatus.PLAN_SLIP_DAYS ? "slipping" : "at_risk";
  }

  /** Questions correct ÷ attempted in the log over the last 7 days, today included (Questions, Test and mock totals). */
  static accuracy(entries: readonly LogEntry[], today: string): { correct: number; attempted: number; share: number | null; signal: Signal | null } {
    const from = ZonedCalendar.addDays(today, -6);
    let correct = 0;
    let attempted = 0;
    for (const e of entries) {
      if (e.date < from || e.date > today || e.attempted === null || e.correct === null) continue;
      correct += e.correct;
      attempted += e.attempted;
    }
    const share = attempted > 0 ? correct / attempted : null;
    const { on, slipping } = StudyStatus.ACCURACY;
    return { correct, attempted, share, signal: share === null ? null : share >= on ? "on_track" : share >= slipping ? "slipping" : "at_risk" };
  }
}
