"use server";

import { refresh } from "next/cache";

import { AdminAuth } from "@/domains/admin/server/AdminAuth";

import { MockMarker } from "../server/MockMarker";
import { MockSession } from "../server/MockSession";
import { MockContract } from "../services/MockContract";
import { MockGrader } from "../services/MockGrader";
import type { MockActionState } from "./mocks";

// --- Owner only: written parts (Level III constructed response) ---

/** The attempt's closed written parts with the student's answers, or null when the attempt isn't the client's or isn't closed. */
async function writtenParts(attemptId: string, clientId: string) {
  if (!MockContract.isUuid(attemptId) || !MockContract.isUuid(clientId))
    return null;
  const repo = MockSession.repo();
  const attempt = await repo.attempt(attemptId, clientId);
  if (!attempt || attempt.status !== "completed") return null;
  const [all, responses] = await Promise.all([
    repo.questions(attempt.mockId),
    repo.responses(attemptId),
  ]);
  const answers = new Map(responses.map((r) => [r.questionId, r.answer]));
  const parts = MockGrader.subset(all, attempt.questionIds)
    .filter((q) => q.format === "cr")
    .map((q) => ({ q, answer: answers.get(q.id) ?? "" }));
  return { repo, parts };
}

/** Claude drafts marks for every written part, or the parts of one question's case (with questionId). The owner's own points and notes stay. */
export async function markWithClaude(
  _prev: MockActionState,
  form: FormData,
): Promise<MockActionState> {
  await AdminAuth.requireOwner();
  if (!MockMarker.isConfigured())
    return {
      ok: false,
      message: "Marking is off: set ANTHROPIC_API_KEY in Vercel.",
    };
  const ctx = await writtenParts(
    String(form.get("attemptId")),
    String(form.get("clientId")),
  );
  if (!ctx) return { ok: false, message: "That attempt isn't closed yet." };
  // One button per case or for the whole attempt; either way Claude gets one call per case (vignette).
  const one = ctx.parts.find((p) => p.q.id === form.get("questionId"));
  const parts = one
    ? ctx.parts.filter((p) => (p.q.vignette ?? "") === (one.q.vignette ?? ""))
    : ctx.parts;
  if (parts.length === 0)
    return { ok: false, message: "No written parts to mark." };
  const cases = new Map<string, typeof parts>();
  for (const p of parts)
    cases.set(p.q.vignette ?? "", [
      ...(cases.get(p.q.vignette ?? "") ?? []),
      p,
    ]);
  const attemptId = String(form.get("attemptId"));
  const failed: string[] = [];
  // ponytail: three cases at a time keeps a six-case session inside the page's 300 s; a queue if sessions grow.
  const list = [...cases.entries()];
  for (let i = 0; i < list.length; i += 3) {
    await Promise.all(
      list.slice(i, i + 3).map(async ([text, set]) => {
        try {
          const drafts = await MockMarker.markSet(
            text,
            set.map(({ q, answer }) => ({
              id: q.id,
              prompt: q.question,
              points: q.points,
              guideline: q.explanation ?? "",
              template: q.template,
              answer,
            })),
          );
          for (const { q } of set) {
            const draft = drafts.get(q.id);
            if (draft) await ctx.repo.saveDraft(attemptId, q.id, draft);
            else failed.push(`Q${q.number}`);
          }
        } catch (error) {
          console.error("[mocks] marking failed", error);
          failed.push(...set.map(({ q }) => `Q${q.number}`));
        }
      }),
    );
  }
  refresh();
  return failed.length
    ? {
        ok: false,
        message: `Marked ${parts.length - failed.length} of ${parts.length}. Not marked: ${failed.join(", ")}. Try again.`,
      }
    : {
        ok: true,
        message: `Claude marked ${parts.length} part${parts.length === 1 ? "" : "s"}. Check them before you release.`,
      };
}

/** The owner's points and note for one written part. */
export async function saveWrittenMark(
  _prev: MockActionState,
  form: FormData,
): Promise<MockActionState> {
  await AdminAuth.requireOwner();
  const attemptId = String(form.get("attemptId"));
  const questionId = String(form.get("questionId"));
  const awarded = Number(form.get("awarded"));
  const note = String(form.get("note") ?? "").slice(0, MockContract.MAX_ANSWER);
  if (!MockContract.isUuid(attemptId) || !MockContract.isUuid(questionId))
    return { ok: false, message: "Unknown part." };
  if (
    String(form.get("awarded") ?? "").trim() === "" ||
    !Number.isFinite(awarded) ||
    awarded < 0 ||
    (awarded * 2) % 1 !== 0
  ) {
    return { ok: false, message: "Points must be 0 or more, in halves." };
  }
  const saved = await MockSession.repo().saveMark(
    attemptId,
    questionId,
    awarded,
    note,
  );
  if (!saved)
    return {
      ok: false,
      message:
        "Not saved: more than the part's points, or the attempt isn't closed.",
    };
  refresh();
  return { ok: true, message: "Saved." };
}

/** Shows the written marks to the student. Every written part needs points first. */
export async function releaseWrittenMarks(
  _prev: MockActionState,
  form: FormData,
): Promise<MockActionState> {
  await AdminAuth.requireOwner();
  const attemptId = String(form.get("attemptId"));
  if (!MockContract.isUuid(attemptId))
    return { ok: false, message: "Unknown attempt." };
  const released = await MockSession.repo().releaseMarks(attemptId);
  if (!released)
    return {
      ok: false,
      message: "Give every written part points first (0 for a blank one).",
    };
  refresh();
  return { ok: true, message: "Released." };
}
