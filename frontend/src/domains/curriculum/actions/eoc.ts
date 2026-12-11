"use server";

import { MockRepository } from "@/domains/mocks/server/MockRepository";
import { MockContract } from "@/domains/mocks/services/MockContract";
import { MockGrader } from "@/domains/mocks/services/MockGrader";
import type { MockResponse, OptionLetter } from "@/domains/mocks/types";
import { StudentAuth } from "@/domains/students/server/StudentAuth";

import { CurriculumRepository } from "../server/CurriculumRepository";
import { EocSets } from "../services/EocSets";
import { NotesAccess } from "../services/NotesAccess";

/**
 * Saves one finished end-of-chapter case: the only write of a practice set (checking each answer happens in the browser).
 * The case and its answers are read again here and marked here, never taken from the browser; it lands as a private
 * "chapter" attempt, so Progress (practice by chapter) and the Mistakes notebook pick it up.
 * ponytail: a new private mock per save (a retake too); reuse the student's mock for the case if these rows ever matter.
 */
export async function saveEocSet(input: {
  readingId: string;
  name: string;
  picks: Record<string, string | null>;
}): Promise<{ ok: true; score: number; total: number } | { ok: false }> {
  const me = await StudentAuth.current();
  const repo = MockRepository.fromEnv();
  const readingId = String(input?.readingId ?? "");
  const syllabus = me ? NotesAccess.syllabus(me.courses, readingId) : undefined;
  if (!me || !repo || !syllabus || !readingId.startsWith(`${syllabus}.`))
    return { ok: false };
  const curriculum = await CurriculumRepository.fromEnv()?.load(syllabus);
  const reading = curriculum?.reading(readingId);
  if (!curriculum || !reading) return { ok: false };

  const set = EocSets.group(
    await repo.eocQuestions(curriculum.level, reading.title),
  ).find((s) => s.name === input.name);
  if (!set) return { ok: false };
  const responses: MockResponse[] = set.questions.map((q) => {
    const picked = input.picks?.[q.id];
    return {
      questionId: q.id,
      selected: MockContract.LETTERS.includes(picked as OptionLetter)
        ? (picked as OptionLetter)
        : null,
      flagged: false,
      notes: "",
      seconds: 0,
      confidence: null,
      answer: "",
    };
  });
  const grade = MockGrader.grade(set.questions, responses);
  const exam = {
    title: EocSets.title(reading.n, set.name),
    mockType: "chapter" as const,
    source: EocSets.SOURCE,
    level: curriculum.level,
    durationMinutes: MockContract.minutes(
      set.questions.length,
      "chapter",
      curriculum.level,
    ),
  };
  const mockId = await repo.drill(me.id, exam, {
    quotas: [],
    ids: set.questions.map((q) => q.id),
    avoid: [],
  });
  const attemptId = mockId ? await repo.start(me.id, mockId) : null;
  const saved = attemptId
    ? await repo.complete(attemptId, me.id, grade, responses)
    : false;
  return saved
    ? { ok: true, score: grade.score, total: grade.total }
    : { ok: false };
}
