"use server";

import { revalidatePath } from "next/cache";

import { CurriculumRepository } from "@/domains/curriculum/server/CurriculumRepository";
import { Curriculum } from "@/domains/curriculum/services/Curriculum";
import { StudentAuth } from "@/domains/students/server/StudentAuth";

import { AccountabilityRepository } from "../server/AccountabilityRepository";
import { StudyGoalContract } from "../services/StudyGoalContract";
import { StudySchedule } from "../services/StudySchedule";
import type { FormResult } from "../types";

/** The student's own plan and log (077). Always theirs, from their session, never the form. */

const SIGNED_OUT = { ok: false, message: "Sign in again." } as const;

export async function saveStudyGoal(_: FormResult, form: FormData): Promise<FormResult> {
  const me = await StudentAuth.current();
  const repo = AccountabilityRepository.fromEnv();
  if (!me || !repo) return SIGNED_OUT;
  const options = await repo.options(me.id);
  const parsed = StudyGoalContract.goal(form, options);
  if (!parsed.ok) return { ok: false, message: parsed.error };
  const level = options.find((o) => o.course === parsed.value.course)!.level;
  if (!(await repo.saveGoal(me.id, level, parsed.value))) return { ok: false, message: "Couldn't save. Pick another time zone or refresh." };
  revalidatePath("/student");
  return { ok: true, message: "Saved." };
}

export async function logStudyTime(_: FormResult, form: FormData): Promise<FormResult> {
  const me = await StudentAuth.current();
  const repo = AccountabilityRepository.fromEnv();
  if (!me || !repo) return SIGNED_OUT;
  const [facts] = await repo.facts(me.id);
  if (!facts?.goal.live) return { ok: false, message: "Set your study goal first." };
  const today = new StudySchedule(facts.schedule).today();
  const parsed = StudyGoalContract.log(form, today, facts.goal.startedOn, facts.goal.level);
  if (!parsed.ok) return { ok: false, message: parsed.error };
  // A reading from the timer counts only under its own module; if the student changed the module, it's dropped.
  const { readingId, topic } = parsed.value;
  const syllabus = readingId ? Curriculum.idOf(readingId) : undefined;
  const curriculum = syllabus ? await CurriculumRepository.fromEnv()?.load(syllabus) : null;
  const entry = { ...parsed.value, readingId: readingId && topic && curriculum?.readingFits(readingId, topic) ? readingId : null };
  const saved = await repo.addLog(me.id, facts.goal.course, entry);
  if (saved === "over_cap") return { ok: false, message: "That's over 8 hours for that day." };
  if (saved === "refused") return { ok: false, message: "Couldn't save. Refresh and try again." };
  revalidatePath("/student");
  return { ok: true, message: StudyGoalContract.countsForStreak(entry.date, today) ? "Logged." : "Logged. Too late to count for your streak." };
}

export async function removeStudyTime(form: FormData): Promise<void> {
  const me = await StudentAuth.current();
  const repo = AccountabilityRepository.fromEnv();
  if (!me || !repo) return;
  if (await repo.removeLog(me.id, String(form.get("id") ?? ""))) revalidatePath("/student");
}
