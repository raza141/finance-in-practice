import { type EocSet, EocSets } from "../services/EocSets";
import type { EocSetView } from "./EocPractice";

/** The reading's cases for its Practice list: name, size, and the student's last score. */
export function practiceViews(
  sets: EocSet[],
  readingN: number,
  scores: { title: string; score: number; total: number }[],
): EocSetView[] {
  const last = new Map(
    scores.map((s) => [EocSets.nameOf(s.title, readingN), s]),
  );
  return sets.map((s) => {
    const l = last.get(s.name);
    return {
      name: s.name,
      count: s.questions.length,
      last: l ? { score: l.score, total: l.total } : null,
    };
  });
}
