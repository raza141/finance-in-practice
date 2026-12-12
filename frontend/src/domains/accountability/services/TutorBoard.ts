import type { StudentProgress } from "./StudyProgress";
import { OnTrack } from "./OnTrack";
import { StudyFormat as F } from "./StudyFormat";

export interface BoardRow {
  progress: StudentProgress;
  /** Why they're flagged; empty: they aren't. */
  flags: string[];
}

/** F5: who needs the tutor first. Pure. */
export class TutorBoard {
  static readonly MISSED_FLAG = 3;
  /** Days into a plan with nothing logged before "Not started yet". */
  static readonly NOT_STARTED_DAYS = 3;
  /** A new plan's first days carry no score flag: the score means little before there is anything to measure. */
  static readonly GRACE_DAYS = 7;

  /** What the tutor should look at, named by its cause. */
  static flags({ streak, onTrack, goal, plan, today, lastActive }: Pick<StudentProgress, "streak" | "onTrack" | "goal" | "plan" | "today" | "lastActive">): string[] {
    const days = (Date.parse(today) - Date.parse(goal.startedOn)) / 86_400_000;
    if (lastActive === null) return days >= TutorBoard.NOT_STARTED_DAYS ? ["Not started yet"] : [];
    const flags: string[] = [];
    if (streak.missedRun >= TutorBoard.MISSED_FLAG) flags.push(`${streak.missedRun} study days missed`);
    if (onTrack && onTrack.score < OnTrack.AMBER && days >= TutorBoard.GRACE_DAYS) {
      const planned = plan.total ? (goal.targetHours * plan.elapsed) / plan.total : 0;
      flags.push(`Behind plan: ${F.hours(plan.hoursDone)} of ${F.hours(planned)}`);
    }
    return flags;
  }

  /** Open plans with the exam still ahead: flagged first, then the lowest score, then the most days missed. */
  static rows(all: readonly StudentProgress[]): BoardRow[] {
    const score = (r: BoardRow) => r.progress.onTrack?.score ?? 101;
    return all
      .filter((p) => p.goal.live && (p.plan.daysLeft === null || p.plan.daysLeft >= 0))
      .map((progress) => ({ progress, flags: TutorBoard.flags(progress) }))
      .sort(
        (a, b) =>
          Number(b.flags.length > 0) - Number(a.flags.length > 0) ||
          score(a) - score(b) ||
          b.progress.streak.missedRun - a.progress.streak.missedRun ||
          a.progress.goal.name.localeCompare(b.progress.goal.name),
      );
  }
}
