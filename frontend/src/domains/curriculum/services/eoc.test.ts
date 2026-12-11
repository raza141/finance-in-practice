import { describe, expect, it } from "vitest";

import type { MockQuestion } from "@/domains/mocks/types";

import { EocSets } from "./EocSets";

const q = (id: string, vignette: string): MockQuestion => ({
  id,
  number: 1,
  topic: "Equity Investments",
  vignette,
  question: "Q",
  options: ["a", "b", "c"],
  kind: "",
  format: "mc",
  points: 0,
  template: "",
  correct: "A",
  explanation: "",
  why: ["", "", ""],
});

describe("EocSets", () => {
  it("groups cases in first-seen order and names them after the analyst", () => {
    const sets = EocSets.group([
      q("1", "Leila Saadeh, CFA, values…"),
      q("2", "Rekha Pillai, CFA, is…"),
      q("3", "Leila Saadeh, CFA, values…"),
    ]);
    expect(sets.map((s) => [s.name, s.questions.map((x) => x.id)])).toEqual([
      ["Leila Saadeh", ["1", "3"]],
      ["Rekha Pillai", ["2"]],
    ]);
  });

  it("round-trips a saved title to its case for that reading only", () => {
    const t = EocSets.title(19, "Leila Saadeh");
    expect(EocSets.nameOf(t, 19)).toBe("Leila Saadeh");
    expect(EocSets.nameOf(t, 1)).toBeNull();
    expect(EocSets.readingN(t)).toBe(19);
    expect(EocSets.readingN("FIP L2 MOCK 1 - Session 1")).toBeNull();
  });
});
