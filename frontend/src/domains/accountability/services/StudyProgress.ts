import type { StudyFacts, StudyGoal } from "../types";
import { OnTrack, type OnTrackState } from "./OnTrack";
import { StreakEngine, type StreakState } from "./StreakEngine";
import { StudyPlan, type PlanState } from "./StudyPlan";
import { StudySchedule } from "./StudySchedule";
import { TopicAccuracy } from "./TopicAccuracy";

export interface StudentProgress {
  goal: StudyGoal;
  schedule: StudySchedule;
  today: string;
  plan: PlanState;
  /** Null before the first study day is over, with no exam date, or after the exam. */
  onTrack: OnTrackState | null;
  streak: StreakState;
  /** Days with any study, oldest first. */
  activeDays: string[];
  lastActive: string | null;
  /** Plain share right over 14 days. */
  accuracy: number | null;
  chapters: StudyFacts["chapters"];
  weakest: StudyFacts["weakest"];
  mockScores: number[];
  /** Hours towards the goal since Monday and today, and the week's target: hours a day × study days. */
  week: { hours: number; today: number; target: number };
}

/** One student's whole picture from their facts: the portal and the tutor's page read the same one. Pure. */
export class StudyProgress {
  static of(facts: StudyFacts, now: Date = new Date()): StudentProgress {
    const { goal } = facts;
    const schedule = new StudySchedule(facts.schedule);
    const today = schedule.today(now);
    const plan = StudyPlan.state({ goal, schedule, minutes: facts.goalMinutes, today });
    const studied = [...facts.days.filter((d) => d.questions > 0 || d.minutes > 0), ...facts.goalMinutes.filter((d) => d.minutes > 0)];
    const activeDays = [...new Set(studied.map((d) => d.date))].sort();
    return {
      goal,
      schedule,
      today,
      plan,
      onTrack:
        plan.elapsed > 0 && plan.daysLeft !== null && plan.daysLeft >= 0
          ? OnTrack.score({ hoursDone: plan.hoursDone, targetHours: goal.targetHours, elapsed: plan.elapsed, total: plan.total, chapters: facts.chapters, marks: facts.marks, bank: !goal.selfStudy })
          : null,
      streak: StreakEngine.state({ days: facts.days, schedule, today, trackedFrom: goal.createdOn, barMinutes: StreakEngine.barMinutes(goal.hoursPerDay) }),
      activeDays,
      lastActive: activeDays.at(-1) ?? null,
      accuracy: OnTrack.plainAccuracy(facts.marks),
      chapters: facts.chapters,
      weakest: facts.weakest,
      mockScores: facts.mockScores,
      week: {
        hours: facts.goalMinutes.filter((d) => d.date >= TopicAccuracy.weekStart(today) && d.date <= today).reduce((n, d) => n + d.minutes, 0) / 60,
        today: facts.goalMinutes.filter((d) => d.date === today).reduce((n, d) => n + d.minutes, 0) / 60,
        target: goal.hoursPerDay * schedule.days.length,
      },
    };
  }
}
