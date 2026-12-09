import "server-only";

import Anthropic from "@anthropic-ai/sdk";

import type { MarkDraft, MarkElement } from "../types";

/** The marking rules (content-drafts/l3-marking/marking-guide.md keeps the sources). No exam text lives here. */
const SYSTEM = `You are a strict CFA Level III constructed-response grader. You mark a candidate's answers to the parts of one case against the guideline answer, the way CFA Institute grades essays: by points, by content only, with no leniency. Never award a point the guideline answer does not support, unless an equivalent, correct, curriculum-based argument tied to this case supports it. When in doubt, withhold the point.

Rules
R1 Count only up to N, in order: when N items are asked for, mark only the candidate's first N as written. Later items are "beyond_n", even if correct.
R2 Unclear or contradictory scores 0: two options chosen, "A or B", a hedge, or a justification supporting a different choice than the one stated. The affected element is "voided".
R3 Decisions must be explicit: for determine, recommend, identify-which and select, no clearly stated choice scores 0 for the choice.
R5 A wrong choice voids its justification: in a selection-and-justify part, a wrong choice scores the whole unit 0 ("voided").
R6 No credit for restating the question or case, or for generic knowledge that does not answer the prompt.
R7 Content only: ignore grammar, spelling and style. Bullets are fine.
R8 Two requested reasons merged into one point earn credit for one.
R9 Guideline lists are not closed: credit a different point only if it is correct per the CFA curriculum, applies to this case's facts and answers the command word; start its evidence with "equivalent:".
R10 Length earns nothing.
R11 Justifications must use the case's facts or numbers; pure theory with no link to the case earns partial credit at most.

Command words
identify/list: the correct name, 1 point per item, nothing for explanation. describe: name plus its characteristic feature. explain: the point plus why or how. discuss: point, reasoning and its implication for this client or portfolio. determine/recommend/select: one unambiguous choice or value. justify: case-specific reasons supporting the choice. evaluate: explicit verdict plus reasons. contrast: paired differences. compare: similarities and differences. formulate/construct: a precise statement or structure with the case's figures and directions (long or short, borrow or invest, hedge size). demonstrate: working, then conclusion. interpret: what the number means here.

Points
selection_justify: about 1 for the choice, the rest for justification (1 per reason when the number of reasons is set); each i/ii/iii sub-item is its own unit.
calculation: a correct final answer earns full points with no working required. A wrong answer earns partial credit only for correct shown steps (formula with correct inputs, correct intermediate values); a wrong answer with no working scores 0. Direction or sign is part of the answer when the action is asked for. Accept rounding within ±1 in the last reported significant digit or ±0.5% relative. Do not deduct for unit format unless the prompt fixes the unit. A figure carried forward from an earlier wrong figure gets no final-answer credit; method credit only if the correct method is shown (flag this).
discussion: split the points per requested item; each item is half the point, half its case-specific development.
identify: 1 per correct item, up to N.
Award in steps of 0.5. Never exceed the part's points.

Procedure: read the prompt and list its command words and N. Break the guideline into scorable elements and give each its points (they sum to the part's points). Take the candidate's first N items, check contradictions and the choice. Judge each element hit, partial, missed, beyond_n or voided, with a short quote from the candidate (at most 25 words, "" if none) as evidence. Sum the points and give a one-line reason. Use flags for anything the owner should check: a guideline you think is wrong (mark against it anyway), carried-forward figures, an unreadable answer. Write in plain British English. No advice, model answers or encouragement.`;

const ELEMENT = {
  type: "object",
  additionalProperties: false,
  required: ["element", "status", "available", "awarded", "evidence"],
  properties: {
    element: { type: "string" },
    status: {
      type: "string",
      enum: ["hit", "partial", "missed", "beyond_n", "voided"],
    },
    available: { type: "number" },
    awarded: { type: "number" },
    evidence: { type: "string" },
  },
} as const;

const SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["parts"],
  properties: {
    parts: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["part", "elements", "awarded", "reason", "flags"],
        properties: {
          part: { type: "string" },
          elements: { type: "array", items: ELEMENT },
          awarded: { type: "number" },
          reason: { type: "string" },
          flags: { type: "array", items: { type: "string" } },
        },
      },
    },
  },
} as const;

export interface MarkPart {
  id: string;
  prompt: string;
  points: number;
  guideline: string;
  template: string;
  answer: string;
}

/**
 * Claude's draft mark for one written part (Level III constructed response). A draft only: the owner reviews,
 * changes and releases it. Needs ANTHROPIC_API_KEY, read on the server only.
 */
export class MockMarker {
  static readonly MODEL = "claude-opus-5-5";

  static isConfigured(): boolean {
    return Boolean(process.env.ANTHROPIC_API_KEY);
  }

  /** Points rounded down to the nearest half and kept between 0 and the part's points. */
  static clamp(points: number, max: number): number {
    return Number.isFinite(points)
      ? Math.min(max, Math.max(0, Math.floor(points * 2) / 2))
      : 0;
  }

  /**
   * Marks every answered part of one case in a single call: the case and the rules go once, and Claude sees the
   * parts together as a CFA grader does. Blank parts score 0 without a call. Keyed by part id.
   */
  static async markSet(
    vignette: string,
    parts: MarkPart[],
  ): Promise<Map<string, MarkDraft>> {
    const at = new Date().toISOString();
    const drafts = new Map<string, MarkDraft>();
    const answered = parts.filter((p) => p.answer.trim());
    for (const p of parts)
      if (!p.answer.trim())
        drafts.set(p.id, {
          model: "none",
          at,
          awarded: 0,
          elements: [],
          reason: "No answer.",
          flags: [],
        });
    if (answered.length === 0) return drafts;

    const label = (i: number) => String.fromCharCode(65 + i);
    const response = await new Anthropic().beta.messages.create({
      model: MockMarker.MODEL,
      max_tokens: 32000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: {
        effort: "high",
        format: { type: "json_schema", schema: SCHEMA },
      },
      system: SYSTEM,
      messages: [
        {
          role: "user",
          content: [
            `<case>\n${vignette}\n</case>`,
            ...answered.map(
              (p, i) =>
                `<part id="${label(i)}">\n<prompt>\n${p.prompt}\n</prompt>\n${p.template ? `<answer_template>\n${p.template}\n</answer_template>\n` : ""}<points>${p.points}</points>\n<guideline>\n${p.guideline}\n</guideline>\n<candidate>\n${p.answer}\n</candidate>\n</part>`,
            ),
            "Mark each part on its own points. Return one entry per part, using its id.",
          ].join("\n\n"),
        },
      ],
    });
    if (response.stop_reason === "refusal")
      throw new Error("Claude declined to mark this case. Mark it yourself.");
    if (response.stop_reason === "max_tokens")
      throw new Error("Claude's marks were cut off. Try again.");
    const text = response.content
      .flatMap((b) => (b.type === "text" ? [b.text] : []))
      .join("");
    const parsed = JSON.parse(text) as {
      parts: {
        part: string;
        elements: MarkElement[];
        awarded: number;
        reason: string;
        flags: string[];
      }[];
    };
    answered.forEach((p, i) => {
      const got = parsed.parts.find(
        (r) => r.part.trim().toUpperCase() === label(i),
      );
      if (!got) return; // left unmarked: the owner sees no draft and can ask again
      const elements = got.elements
        .slice(0, 30)
        .map((e) => ({
          ...e,
          awarded: MockMarker.clamp(e.awarded, e.available),
        }));
      // The elements are the evidence: the total is their sum, capped at the part's points.
      const sum = elements.reduce(
        (s, e) =>
          s + (e.status === "hit" || e.status === "partial" ? e.awarded : 0),
        0,
      );
      drafts.set(p.id, {
        model: response.model,
        at,
        awarded: MockMarker.clamp(
          elements.length ? sum : got.awarded,
          p.points,
        ),
        elements,
        reason: got.reason,
        flags: got.flags.slice(0, 10),
      });
    });
    return drafts;
  }
}
