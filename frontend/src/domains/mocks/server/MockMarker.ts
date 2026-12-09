import "server-only";

import Anthropic from "@anthropic-ai/sdk";

import { MarkingPrompt, type MarkPart } from "../services/MarkingPrompt";
import type { MarkDraft, MarkElement } from "../types";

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

export type { MarkPart };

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

    const response = await new Anthropic().beta.messages.create({
      model: MockMarker.MODEL,
      max_tokens: 32000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: {
        effort: "high",
        format: { type: "json_schema", schema: SCHEMA },
      },
      system: MarkingPrompt.RULES,
      messages: [
        {
          role: "user",
          content: MarkingPrompt.parts(vignette, answered),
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
        (r) => r.part.trim().toUpperCase() === MarkingPrompt.label(i),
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
