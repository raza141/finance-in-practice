"use server";

import { revalidatePath } from "next/cache";

import { AdminAuth } from "@/domains/admin/server/AdminAuth";
import { StudentAuth } from "@/domains/students/server/StudentAuth";

import { CurriculumRepository } from "../server/CurriculumRepository";
import { LosProgressRepository } from "../server/LosProgressRepository";
import { Curriculum } from "../services/Curriculum";
import { LosProgressContract } from "../services/LosProgressContract";
import type { Confidence } from "../types";

/**
 * A student's mark on one LOS: confidence, "Ask in session" and its one-line note. Always their own, from their
 * session, never the call. No page refresh: the syllabus row has already changed on screen.
 */
export async function saveLosMark(input: {
  losId: string;
  confidence: Confidence | null;
  ask: boolean;
  note: string | null;
}): Promise<{ ok: boolean; message?: string }> {
  const me = await StudentAuth.current();
  const repo = LosProgressRepository.fromEnv();
  if (!me || !repo) return { ok: false, message: "Sign in again." };
  const syllabus =
    typeof input?.losId === "string" ? Curriculum.idOf(input.losId) : undefined;
  const curriculum = syllabus
    ? await CurriculumRepository.fromEnv()?.load(syllabus)
    : null;
  if (!curriculum)
    return {
      ok: false,
      message: "The syllabus isn't available. Try again later.",
    };
  const parsed = LosProgressContract.mark(input ?? {}, curriculum);
  if (!parsed.ok) return { ok: false, message: parsed.error };
  if (!(await repo.save(me.id, parsed.value)))
    return { ok: false, message: "Your course isn't open." };
  return { ok: true };
}

/** The student's EOC question count for one reading (from their book); null clears it. Their own, from their session. */
export async function saveEocTotal(
  readingId: string,
  total: number | null,
): Promise<{ ok: boolean; message?: string }> {
  const me = await StudentAuth.current();
  const repo = LosProgressRepository.fromEnv();
  if (!me || !repo) return { ok: false, message: "Sign in again." };
  const syllabus =
    typeof readingId === "string" ? Curriculum.idOf(readingId) : undefined;
  const curriculum = syllabus
    ? await CurriculumRepository.fromEnv()?.load(syllabus)
    : null;
  if (!curriculum)
    return {
      ok: false,
      message: "The syllabus isn't available. Try again later.",
    };
  const parsed = LosProgressContract.eocTotal({ readingId, total }, curriculum);
  if (!parsed.ok) return { ok: false, message: parsed.error };
  if (
    !(await repo.saveEocTotal(
      me.id,
      parsed.value.readingId,
      parsed.value.total,
    ))
  )
    return { ok: false, message: "Your course isn't open." };
  return { ok: true };
}

/** The tutor covered an asked LOS. Owner only; the student's confidence stays. */
export async function clearLosAsk(
  clientId: string,
  losId: string,
): Promise<{ ok: boolean }> {
  await AdminAuth.requireOwner();
  const repo = LosProgressRepository.fromEnv();
  if (!repo || typeof clientId !== "string" || typeof losId !== "string")
    return { ok: false };
  const ok = await repo.clearAsk(clientId, losId);
  if (ok) revalidatePath("/admin/accountability");
  return { ok };
}

/** The tutor's notes on one reading, from the admin notes page; an empty box removes them. Owner only. */
export async function saveReadingNote(
  _: { ok?: boolean; message?: string },
  form: FormData,
): Promise<{ ok: boolean; message?: string }> {
  await AdminAuth.requireOwner();
  const readingId = form.get("readingId");
  const syllabus =
    typeof readingId === "string" ? Curriculum.idOf(readingId) : undefined;
  const repo = CurriculumRepository.fromEnv();
  const curriculum = syllabus && repo ? await repo.load(syllabus) : null;
  if (!repo || !curriculum)
    return { ok: false, message: "The syllabus isn't available." };
  const parsed = LosProgressContract.readingNote(
    { readingId, body: form.get("body") },
    curriculum,
  );
  if (!parsed.ok) return { ok: false, message: parsed.error };
  await repo.saveNote(parsed.value.readingId, parsed.value.body);
  revalidatePath("/admin/accountability/notes");
  return { ok: true };
}
