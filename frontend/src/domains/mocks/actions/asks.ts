"use server";

import { revalidatePath } from "next/cache";

import { AdminAuth } from "@/domains/admin/server/AdminAuth";
import { StudentAuth } from "@/domains/students/server/StudentAuth";

import { MockRepository } from "../server/MockRepository";
import { MockContract } from "../services/MockContract";

const MAX_NOTE = 300;

/** "Ask your tutor" on a question the student has answered. Their own, from their session; the note is optional. */
export async function askTutor(questionId: unknown, note: unknown): Promise<{ ok: boolean; message?: string }> {
  const me = await StudentAuth.current();
  const repo = MockRepository.fromEnv();
  if (!me || !repo) return { ok: false, message: "Sign in again." };
  if (!MockContract.isUuid(questionId)) return { ok: false, message: "That question isn't available." };
  const text = typeof note === "string" ? note.trim().slice(0, MAX_NOTE) : "";
  if (!(await repo.ask(me.id, questionId, text || null))) return { ok: false, message: "That question isn't available." };
  return { ok: true };
}

/** The tutor covered it in session. Owner only. */
export async function clearQuestionAsk(clientId: unknown, questionId: unknown): Promise<{ ok: boolean }> {
  await AdminAuth.requireOwner();
  const repo = MockRepository.fromEnv();
  if (!repo || !MockContract.isUuid(clientId) || !MockContract.isUuid(questionId)) return { ok: false };
  const ok = await repo.clearAsk(clientId, questionId);
  if (ok) revalidatePath("/admin/accountability");
  return { ok };
}
