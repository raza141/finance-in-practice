import { MockExhibits } from "@/domains/mocks/services/MockExhibits";

import type { Confidence } from "../types";
import { Curriculum } from "./Curriculum";

type Parsed<T> = { ok: true; value: T } | { ok: false; error: string };

export interface MarkInput {
  losId: string;
  confidence: Confidence | null;
  ask: boolean;
  note: string | null;
}

/** A student's LOS mark, checked. Server actions are public endpoints: nothing here trusts the browser. */
export class LosProgressContract {
  static readonly MAX_NOTE = 120;
  static readonly MAX_EOC = 999;
  /** reading_notes' CHECK (098). */
  static readonly MAX_NOTES = 100_000;

  /** A reading's EOC question count from the student's book; empty clears it. */
  static eocTotal(
    input: { readingId: unknown; total: unknown },
    curriculum: Curriculum,
  ): Parsed<{ readingId: string; total: number | null }> {
    const readingId =
      typeof input.readingId === "string" ? input.readingId : "";
    if (!curriculum.reading(readingId)?.los.length)
      return { ok: false, error: "That reading isn't in the syllabus." };
    if (input.total === null || input.total === "")
      return { ok: true, value: { readingId, total: null } };
    const total =
      typeof input.total === "number" ? input.total : Number(input.total);
    if (
      !Number.isInteger(total) ||
      total < 1 ||
      total > LosProgressContract.MAX_EOC
    )
      return {
        ok: false,
        error: `EOC questions: a whole number, 1 to ${LosProgressContract.MAX_EOC}.`,
      };
    return { ok: true, value: { readingId, total } };
  }

  /** The tutor's notes on one reading (reading_notes, 098): exhibit text, checked like a mock's. Empty removes them. */
  static readingNote(
    input: { readingId: unknown; body: unknown },
    curriculum: Curriculum,
  ): Parsed<{ readingId: string; body: string | null }> {
    const readingId =
      typeof input.readingId === "string" ? input.readingId : "";
    if (!curriculum.reading(readingId))
      return { ok: false, error: "That reading isn't in the syllabus." };
    const body =
      typeof input.body === "string"
        ? input.body.replace(/\r\n?/g, "\n").trim()
        : "";
    if (!body) return { ok: true, value: { readingId, body: null } };
    if (body.length > LosProgressContract.MAX_NOTES)
      return {
        ok: false,
        error: `Keep the notes to ${LosProgressContract.MAX_NOTES.toLocaleString("en-GB")} characters.`,
      };
    const problems = MockExhibits.problems(body, "Notes");
    if (problems.length) return { ok: false, error: problems.join("; ") };
    return { ok: true, value: { readingId, body } };
  }

  static mark(
    input: { losId: unknown; confidence: unknown; ask: unknown; note: unknown },
    curriculum: Curriculum,
  ): Parsed<MarkInput> {
    const losId = typeof input.losId === "string" ? input.losId : "";
    if (!curriculum.los(losId))
      return { ok: false, error: "That LOS isn't in the syllabus." };
    const confidence =
      input.confidence === null || input.confidence === ""
        ? null
        : Curriculum.CONFIDENCES.find((c) => c === input.confidence);
    if (confidence === undefined)
      return { ok: false, error: "Pick Weak, Building or Strong." };
    if (typeof input.ask !== "boolean")
      return { ok: false, error: "Refresh and try again." };
    const note =
      typeof input.note === "string"
        ? input.note.replace(/\s+/g, " ").trim() || null
        : null;
    if (note && note.length > LosProgressContract.MAX_NOTE)
      return {
        ok: false,
        error: `Keep the note to ${LosProgressContract.MAX_NOTE} characters.`,
      };
    // A note only travels with an ask: it's for the tutor.
    return {
      ok: true,
      value: {
        losId,
        confidence,
        ask: input.ask,
        note: input.ask ? note : null,
      },
    };
  }
}
