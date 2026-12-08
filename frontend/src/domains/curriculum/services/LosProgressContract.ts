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

  static mark(input: { losId: unknown; confidence: unknown; ask: unknown; note: unknown }, curriculum: Curriculum): Parsed<MarkInput> {
    const losId = typeof input.losId === "string" ? input.losId : "";
    if (!curriculum.los(losId)) return { ok: false, error: "That LOS isn't in the syllabus." };
    const confidence = input.confidence === null || input.confidence === "" ? null : Curriculum.CONFIDENCES.find((c) => c === input.confidence);
    if (confidence === undefined) return { ok: false, error: "Pick Weak, Building or Strong." };
    if (typeof input.ask !== "boolean") return { ok: false, error: "Refresh and try again." };
    const note = typeof input.note === "string" ? input.note.replace(/\s+/g, " ").trim() || null : null;
    if (note && note.length > LosProgressContract.MAX_NOTE) return { ok: false, error: `Keep the note to ${LosProgressContract.MAX_NOTE} characters.` };
    // A note only travels with an ask: it's for the tutor.
    return { ok: true, value: { losId, confidence, ask: input.ask, note: input.ask ? note : null } };
  }
}
