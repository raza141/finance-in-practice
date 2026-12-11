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
  let mockId = await repo.ownExam(me.id, readingId, title);
  if (!mockId) {
    const set = EocSets.group(
      await repo.eocQuestions(readingId),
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
      readingId,
    );
  }
  const attemptId = mockId ? await repo.start(me.id, mockId) : null;
  redirect(attemptId ? `/student/mocks/${attemptId}` : back);
}

/** Cases in a mixed set: one each from that many of the readings the student has practised. */
const MIXED_CASES = 3;

/**
 * A mixed set: cases picked at random from the readings where the student has finished at least one case, one per
 * reading, so they meet the readings side by side as the exam does. A new private set each time (EOC, no reading), kept
 * out of mock history like every case.
 */
export async function openMixedSet(form: FormData): Promise<void> {
  const from = String(form.get("reading") ?? "");
  const me = await StudentAuth.current();
  if (!me) redirect("/student");
  const repo = MockRepository.fromEnv();
  const syllabus = NotesAccess.syllabus(me.courses, from);
  if (!repo || !syllabus) redirect("/student/study");
  const curriculum = await CurriculumRepository.fromEnv()?.load(syllabus);
  if (!curriculum) redirect("/student/study");
  const back = EocSets.practiceHref(from);
  const open = await repo.openMixedAttempt(me.id);
  if (open) redirect(`/student/mocks/${open}`);
  const practised = Object.entries(await repo.eocSummary(me.id, syllabus))
    .filter(([, p]) => p.done > 0)
    .map(([id]) => id);
  const shuffle = <T,>(xs: T[]) => xs.map((x) => [Math.random(), x] as const).sort((a, b) => a[0] - b[0]).map(([, x]) => x);
  const picked = await Promise.all(
    shuffle(practised)
      .slice(0, MIXED_CASES)
      .map(async (id) => ({ id, set: shuffle(EocSets.group(await repo.eocQuestions(id)))[0] })),
  );
  const cases = picked.filter((p) => p.set);
  if (cases.length < 2) redirect(back);
  const readings = cases.map((c) => curriculum.reading(c.id)?.n).filter((n) => n !== undefined).sort((a, b) => a - b);
  const ids = cases.flatMap((c) => c.set.questions.map((q) => q.id));
  const mockId = await repo.drill(
    me.id,
    {
      title: `EOC · Mixed · Readings ${readings.join(", ")}`,
      mockType: "chapter",
      source: EocSets.SOURCE,
      level: curriculum.level,
      durationMinutes: MockContract.minutes(ids.length, "chapter", curriculum.level),
    },
    { quotas: [], ids, avoid: [] },
  );
  const attemptId = mockId ? await repo.start(me.id, mockId) : null;
  redirect(attemptId ? `/student/mocks/${attemptId}` : back);
}
