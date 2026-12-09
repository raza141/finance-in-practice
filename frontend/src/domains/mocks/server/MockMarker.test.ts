import { describe, expect, it } from "vitest";

import { MockMarker } from "./MockMarker";

describe("MockMarker", () => {
  it("keeps points in halves between 0 and the part's points", () => {
    expect(MockMarker.clamp(2.7, 4)).toBe(2.5);
    expect(MockMarker.clamp(9, 4)).toBe(4);
    expect(MockMarker.clamp(-1, 4)).toBe(0);
    expect(MockMarker.clamp(Number.NaN, 4)).toBe(0);
  });

  it("gives a blank answer 0 without calling Claude", async () => {
    const drafts = await MockMarker.markSet("Case.", [{ id: "p1", prompt: "Determine the policy.", points: 3, guideline: "Made-up guideline.", template: "", answer: "  " }]);
    expect(drafts.get("p1")).toMatchObject({ model: "none", awarded: 0, elements: [] });
  });
});

describe("MarkingPrompt.forChat", () => {
  it("copies the rules, the case once and every part with its points, guideline and answer", async () => {
    const { MarkingPrompt } = await import("../services/MarkingPrompt");
    const text = MarkingPrompt.forChat("Made-up case.", [
      { id: "1", prompt: "Determine the policy.", points: 3, guideline: "Made-up guideline.", template: "", answer: "My answer" },
      { id: "2", prompt: "Justify it.", points: 2, guideline: "Another.", template: "", answer: "" },
    ]);
    expect(text.startsWith(MarkingPrompt.RULES)).toBe(true);
    expect(text.match(/Made-up case\./g)).toHaveLength(1);
    expect(text).toContain('<part id="A">');
    expect(text).toContain("<points>2</points>");
    expect(text).toContain("(no answer)");
  });
});
