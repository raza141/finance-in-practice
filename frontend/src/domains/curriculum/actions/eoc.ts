"use server";

import { redirect } from "next/navigation";

import { MockRepository } from "@/domains/mocks/server/MockRepository";
import { MockContract } from "@/domains/mocks/services/MockContract";
import { StudentAuth } from "@/domains/students/server/StudentAuth";

import { CurriculumRepository } from "../server/CurriculumRepository";
import { EocSets } from "../services/EocSets";
import { NotesAccess } from "../services/NotesAccess";

/**
 * Opens one end-of-chapter case in the mock player (case on the left, questions on the right, results with every why).
 * The student's private "chapter" mock titled `EOC · Reading 19 · Leila Saadeh` is made on the first open and reused after,
 * and an open attempt resumes; a finished case is a private chapter attempt, so Progress and the Mistakes notebook pick it up.
 * ponytail: a reused mock keeps the questions it was made with; a case reworded in the bank reaches only new students.
 */
export async function openEocSet(form: FormData): Promise<void> {
  const readingId = String(form.get("reading") ?? "");
  const name = String(form.get("name") ?? "");
  const me = await StudentAuth.current();
  if (!me) redirect("/student");
  const repo = MockRepository.fromEnv();
  const syllabus = NotesAccess.syllabus(me.courses, readingId);
  if (!repo || !syllabus || !readingId.startsWith(`${syllabus}.`))
    redirect("/student/study");
  const curriculum = await CurriculumRepository.fromEnv()?.load(syllabus);
  const reading = curriculum?.reading(readingId);
  if (!curriculum || !reading) redirect("/student/study");
  const back = EocSets.practiceHref(readingId);

  const title = EocSets.title(reading.n, name);
  let mockId = await repo.ownExam(me.id, EocSets.SOURCE, title);
  if (!mockId) {
    const set = EocSets.group(
      await repo.eocQuestions(curriculum.level, reading.title),
    ).find((s) => s.name === name);
    if (!set) redirect(back);
    mockId = await repo.drill(
      me.id,
      {
        title,
        mockType: "chapter",
        source: EocSets.SOURCE,
        level: curriculum.level,
        durationMinutes: MockContract.minutes(
          set.questions.length,
          "chapter",
          curriculum.level,
        ),
      },
      { quotas: [], ids: set.questions.map((q) => q.id), avoid: [] },
    );
  }
  const attemptId = mockId ? await repo.start(me.id, mockId) : null;
  redirect(attemptId ? `/student/mocks/${attemptId}` : back);
}
