import { Inline } from "@/domains/journal/components/RichText";
import { ExhibitText } from "@/domains/mocks/components/ExhibitText";

import { type EocSet, EocSets } from "../services/EocSets";
import type { EocSetView } from "./EocPractice";

/** The cases drawn on the server (text, tables, maths), for EocPractice to run in the browser; each with the student's last score. */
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
      vignette: <ExhibitText text={s.questions[0].vignette} />,
      last: l ? { score: l.score, total: l.total } : null,
      questions: s.questions.map((q) => ({
        id: q.id,
        stem: <ExhibitText text={q.question} />,
        options: q.options.map((o, i) => <Inline key={i} text={o} />),
        correct: q.correct ?? "A",
        why: q.why.map((w, i) =>
          w.trim() ? <ExhibitText key={i} text={w} /> : null,
        ),
        explanation: q.explanation.trim() ? (
          <ExhibitText text={q.explanation} />
        ) : null,
      })),
    };
  });
}
