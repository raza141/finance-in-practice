import "server-only";

import type { ReactNode } from "react";

import { siteConfig } from "@/core/config/site";
import { Inline } from "@/domains/journal/components/RichText";

import type { MockRepository } from "../server/MockRepository";
import { ScoreShare } from "../server/ScoreShare";
import { MockContract } from "../services/MockContract";
import { MarkingPrompt } from "../services/MarkingPrompt";
import { MockGrader } from "../services/MockGrader";
import type { ActiveQuestion, MockAttempt, WrittenMark } from "../types";
import { ExhibitText } from "./ExhibitText";
import { MockResults, type RetakeOptions, type ReviewQuestion } from "./MockResults";

/** Question text as the player and the results show it: KaTeX, tables and charts rendered on the server. */
export const renderQuestion = (q: ActiveQuestion) => ({
  id: q.id,
  number: q.number,
  vignette: q.vignette ? <ExhibitText text={q.vignette} /> : null,
  question: <ExhibitText text={q.question} />,
  options: q.options.map((o, i) => <Inline key={i} text={o} />) as [ReactNode, ReactNode, ReactNode],
  kind: q.kind,
  format: q.format,
  points: q.points,
  template: q.template ? <ExhibitText text={q.template} /> : null,
});

const UAE_DAY = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dubai" });

/**
 * A closed attempt's score, topics and every question, in the order that attempt showed them. The student's page and the owner's both use it.
 * The student also gets the two retakes (whole mock, or only the mistakes) while the mock is still open to them.
 */
export async function AttemptResults({ repo, attempt, title, readOnly = false }: { repo: MockRepository; attempt: MockAttempt; title: string; readOnly?: boolean }) {
  const [all, responses, seed, mock, others, marks] = await Promise.all([
    repo.questions(attempt.mockId),
    repo.responses(attempt.id),
    repo.seed(attempt),
    repo.byId(attempt.mockId),
    // A mistakes retake is a different test: no class to compare it with.
    attempt.questionIds ? [] : repo.classScores(attempt.mockId, attempt.clientId),
    repo.writtenMarks(attempt.id),
  ]);
  // The student sees written marks once the owner releases them; the owner always does.
  const marked = new Map(readOnly || attempt.marksReleasedAt ? marks.map((m) => [m.questionId, m]) : []);
  const questions = MockGrader.subset(all, attempt.questionIds);
  const mine = new Map(responses.map((r) => [r.questionId, r]));
  const asked = new Set(readOnly ? [] : await repo.asked(attempt.clientId, questions.map((q) => q.id)));
  const seconds = ((attempt.submittedAt ?? attempt.endsAt).getTime() - attempt.startedAt.getTime()) / 1000;
  const grade = MockGrader.grade(questions, responses);
  const arranged = MockGrader.arrange(questions, seed);
  // "Copy case for marking" sits on the first written part of each case and copies the whole case.
  const markPrompts = new Map<string, string>();
  const casesDone = new Set<string>();
  for (const q of arranged) {
    if (q.format !== "cr" || casesDone.has(q.vignette ?? "")) continue;
    casesDone.add(q.vignette ?? "");
    const parts = arranged
      .filter((x) => x.format === "cr" && x.vignette === q.vignette)
      .map((x) => ({ id: x.id, prompt: x.question, points: x.points, guideline: x.explanation ?? "", template: x.template, answer: mine.get(x.id)?.answer ?? "" }));
    markPrompts.set(q.id, MarkingPrompt.forChat(q.vignette ?? "", parts));
  }
  // The student's own full mock only: a mistakes retake isn't a mock score, and the owner never shares for them.
  const share = readOnly || attempt.questionIds ? null : ScoreShare.fromEnv();
  const shareUrl = share
    ? `${siteConfig.url}${ScoreShare.PATH}/${share.issue({ title, score: grade.score, total: grade.total, date: UAE_DAY.format(attempt.submittedAt ?? attempt.endsAt) })}`
    : null;
  return (
    <MockResults
      attemptId={attempt.id}
      title={attempt.questionIds ? `${title}: mistakes retake` : title}
      readOnly={readOnly}
      grade={grade}
      shareUrl={shareUrl}
      seconds={seconds}
      classAverage={MockGrader.classAverage(others)}
      paceSeconds={mock ? Math.round(MockContract.pace(mock) * 60) : null}
      retake={readOnly ? null : await retakeOptions(repo, attempt, MockGrader.mistakes(questions, responses).length)}
      questions={arranged.map((q) => ({
        ...renderQuestion(q),
        topic: q.topic,
        correct: q.correct,
        explanation: q.explanation ? <ExhibitText text={q.explanation} /> : null,
        why: q.why.map((w, i) => (w ? <Inline key={i} text={w} /> : null)) as ReviewQuestion["why"],
        seconds: mine.get(q.id)?.seconds ?? 0,
        confidence: mine.get(q.id)?.confidence ?? null,
        selected: mine.get(q.id)?.selected ?? null,
        flagged: mine.get(q.id)?.flagged ?? false,
        notes: mine.get(q.id)?.notes ?? "",
        answer: mine.get(q.id)?.answer ?? "",
        awarded: marked.get(q.id)?.awarded ?? null,
        feedback: feedbackOf(marked.get(q.id)),
        markPrompt: markPrompts.get(q.id) ?? null,
        reading: q.readingId ?? null,
        asked: asked.has(q.id),
      }))}
    />
  );
}

/** The owner's note, else Claude's one-line reason. */
function feedbackOf(mark: WrittenMark | undefined): ReactNode {
  const text = mark?.note || mark?.draft?.reason;
  return text ? <ExhibitText text={text} /> : null;
}

/** Null once the mock is unpublished or no longer open to the student. */
async function retakeOptions(repo: MockRepository, attempt: MockAttempt, mistakes: number): Promise<RetakeOptions | null> {
  const [mocks, open] = await Promise.all([repo.published(attempt.clientId), repo.openAttempt(attempt.clientId, attempt.mockId)]);
  const mock = mocks.find((m) => m.id === attempt.mockId);
  if (!mock) return null;
  return {
    mockId: mock.id,
    fullQuestions: mock.questionCount,
    fullMinutes: mock.durationMinutes * MockContract.sessions(mock),
    mistakes,
    mistakeMinutes: MockContract.retakeMinutes(mock, mistakes),
    open,
  };
}
