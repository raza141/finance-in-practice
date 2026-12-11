import { describe, expect, it } from "vitest";

import { NotesLayout, type NoteNode } from "./NotesLayout";

const kinds = (nodes: NoteNode[]) =>
  nodes.map((n) =>
    n.kind === "callout" ? `${n.tone}:${n.blocks.length}` : n.kind,
  );

describe("NotesLayout", () => {
  it("turns the tutor's markers into dividers, headings and callouts", () => {
    const body = [
      "**Class 1**",
      "**LOS (a): Value**",
      "Plain text.",
      "**Note:** our concern is going concern value.",
      "**Note: DLOM**",
      "| A | B |\n| 1 | 2 |",
      "**Case 1: Using NI**",
      "**Eg:** $P = 20$.",
      "$$V = 22$$",
      "So $V = 21$ ⇒ cheap.",
      "Prose ends it.",
      "**Soln:** It is undervalued.",
      "| Next | data |\n| 1 | 2 |",
      "**Solution** ⇒",
      "$$x = 1$$",
      "**Review**",
      "Q5, Pg 255 book.",
      "**Imp:** clean surplus must hold.",
      "**Question solving**",
    ].join("\n\n");
    const nodes = NotesLayout.build(body);
    expect(kinds(nodes)).toEqual([
      "class",
      "h3",
      "block",
      "note:1",
      "note:2",
      "h4",
      "example:3",
      "block",
      "solution:1",
      "block",
      "solution:2",
      "divider",
      "book:1",
      "key:1",
      "h3",
    ]);
    const note = nodes[3] as Extract<NoteNode, { kind: "callout" }>;
    expect(note.blocks[0]).toEqual({
      kind: "p",
      p: { kind: "p", lines: ["our concern is going concern value."] },
    });
    const dlom = nodes[4] as Extract<NoteNode, { kind: "callout" }>;
    expect(dlom.blocks[0]).toEqual({
      kind: "p",
      p: { kind: "p", lines: ["**DLOM**"] },
    });
    expect(NotesLayout.contents(nodes).map((s) => s.text)).toEqual([
      "Class 1",
      "LOS (a): Value",
      "Question solving",
    ]);
  });

  it("leaves plain-text labels alone and reads at 230 words a minute", () => {
    expect(NotesLayout.tone("Case 1: NB = Borrowing − Repayment")).toBeNull();
    expect(NotesLayout.tone("**Q10**")).toBe("question");
    expect(NotesLayout.minutes("word ".repeat(460))).toBe(2);
  });
});
