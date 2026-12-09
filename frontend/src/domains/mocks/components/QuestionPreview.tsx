import { Inline } from "@/domains/journal/components/RichText";

import { MockContract } from "../services/MockContract";
import type { QuestionFormat } from "../types";
import { ExhibitText } from "./ExhibitText";

/**
 * A question as students see it, with the answer in green and the explanation: the admin's mock page, bank and editor.
 * A written part shows its points, its answer box and the guideline answer instead of options.
 */
export function QuestionPreview({
  q,
}: {
  q: { vignette: string; question: string; options: readonly string[]; correct: string | null; explanation: string; format: QuestionFormat; points: number; template: string };
}) {
  return (
    <div className="grid gap-3">
      {q.vignette && <ExhibitText text={q.vignette} className="rounded-lg border border-line p-3" />}
      <ExhibitText text={q.question} />
      {q.format === "cr" ? (
        <>
          <p className="text-sm text-muted">{q.points === 1 ? "1 point" : `${q.points} points`}</p>
          {q.template && <ExhibitText text={q.template} className="rounded-lg border border-line p-3" />}
          <ExhibitText text={q.explanation} className="text-emerald-300" />
        </>
      ) : (
        <>
          <ol className="grid gap-1">
            {q.options.map((o, i) => (
              <li key={i} className={MockContract.LETTERS[i] === q.correct ? "text-emerald-300" : ""}>
                {MockContract.LETTERS[i]}. <Inline text={o} />
              </li>
            ))}
          </ol>
          {q.explanation && <ExhibitText text={q.explanation} className="text-muted" />}
        </>
      )}
    </div>
  );
}
