import { describe, expect, it } from "vitest";

import type { CurriculumData } from "../types";
import { Curriculum } from "./Curriculum";
import { LosProgressContract } from "./LosProgressContract";

/**
 * Made-up text only: the real LOS are CFA Institute's and never enter this public repo. The real data's checks
 * (counts, no mid-sentence splits) run in scripts/curriculum/extract-cfa-l2.mts, which refuses to write bad data.
 */
const DATA: CurriculumData = {
  program: "CFA Level II",
  year: 2027,
  source: "test",
  subjects: [
    { code: "FSA", name: "Financial Statement Analysis", weightMin: 10, weightMax: 15 },
    { code: "EQ", name: "Equities", weightMin: 10, weightMax: 15 },
    { code: "QM", name: "Quantitative Methods", weightMin: 5, weightMax: 10 },
  ],
  readings: [
    { n: 7, subject: "FSA", title: "Reading seven", los: [{ id: "7a", text: "describe the first thing" }] },
    { n: 17, subject: "EQ", title: "Reading seventeen", los: [{ id: "17a", text: "describe, calculate, and interpret a value" }] },
    { n: 41, subject: "ETH", title: "Standard I", todo: "TODO_OFFICIAL_2027_LOS", los: [] },
  ],
};
const c = new Curriculum(DATA);

describe("Curriculum lookups", () => {
  it("round-trips reading and LOS ids, and refuses others", () => {
    const r = c.readings[1];
    expect(c.readingId(r)).toBe("L2.2027.17");
    expect(c.reading("L2.2027.17")).toBe(r);
    expect(c.los("L2.2027.17a")).toEqual({ los: r.los[0], reading: r });
    expect(c.reading("L2.2026.17")).toBeUndefined();
    expect(c.los("L2.2027.17z")).toBeUndefined();
    expect(c.los("L2.2027.17")).toBeUndefined();
    expect(c.readingId(r)).toMatch(Curriculum.READING_ID);
    expect(c.losId(r.los[0])).toMatch(Curriculum.LOS_ID);
  });

  it("finds calculations anywhere in the statement", () => {
    expect(Curriculum.isCalculation({ id: "x", text: "explain, calculate, and compare two made-up numbers" })).toBe(true);
    expect(Curriculum.isCalculation({ id: "x", text: "explain how to Estimate the beta" })).toBe(true);
    expect(Curriculum.isCalculation({ id: "x", text: "use it to forecast rates" })).toBe(true);
    expect(Curriculum.isCalculation({ id: "x", text: "describe the calculation of beta" })).toBe(false);
  });

  it("fits a reading to its study log module by topic code", () => {
    expect(c.readingFits("L2.2027.7", "Financial Statement Analysis")).toBe(true);
    expect(c.readingFits("L2.2027.7", "Equity Investments")).toBe(false);
    expect(c.readingFits("L2.2027.17", "Equity Investments")).toBe(true);
    expect(c.readingFits("L2.2027.99", "Equity Investments")).toBe(false);
  });

  it("rolls logged minutes up by reading and by subject", () => {
    const up = c.rollup([
      { topic: "Equity Investments", readingId: "L2.2027.17", minutes: 60 },
      { topic: "Equity Investments", readingId: null, minutes: 30 },
      { topic: "Financial Statement Analysis", readingId: "L2.2027.7", minutes: 45 },
      { topic: "Financial Statement Analysis", readingId: "L2.2026.7", minutes: 10 },
      { topic: null, readingId: null, minutes: 180 },
    ]);
    expect(up).toEqual({ reading: { 17: 60, 7: 45 }, subject: { EQ: 90, FSA: 55 } });
    expect(Curriculum.moduleOf("EQ")).toBe("Equity Investments");
  });

  it("judges time against weight only past 10 hours, and only outside the range", () => {
    expect(c.weightShares({ QM: 500 }).every((s) => s.status === null)).toBe(true);
    const shares = c.weightShares({ QM: 300, FSA: 360, EQ: 2340 });
    const by = (code: string) => shares.find((s) => s.code === code)!;
    expect(by("QM")).toMatchObject({ percent: 10, status: null }); // 300 of 3000, inside 5–10
    expect(by("FSA")).toMatchObject({ percent: 12, status: null }); // inside 10–15
    expect(by("EQ").status).toBe("over"); // 78%
    expect(c.weightShares({ QM: 600 }).find((s) => s.code === "FSA")?.status).toBe("under"); // 0%
  });
});

describe("LosProgressContract", () => {
  const id = "L2.2027.7a";

  it("takes a confidence, an ask and a one-line note", () => {
    expect(LosProgressContract.mark({ losId: id, confidence: "weak", ask: true, note: "  the  F-test\nagain " }, c)).toEqual({
      ok: true,
      value: { losId: id, confidence: "weak", ask: true, note: "the F-test again" },
    });
    expect(LosProgressContract.mark({ losId: id, confidence: "", ask: false, note: "dropped" }, c)).toEqual({
      ok: true,
      value: { losId: id, confidence: null, ask: false, note: null },
    });
  });

  it("refuses what the browser could fake", () => {
    expect(LosProgressContract.mark({ losId: "L2.2027.99a", confidence: null, ask: false, note: null }, c).ok).toBe(false);
    expect(LosProgressContract.mark({ losId: id, confidence: "amber", ask: false, note: null }, c).ok).toBe(false);
    expect(LosProgressContract.mark({ losId: id, confidence: null, ask: "yes", note: null }, c).ok).toBe(false);
    expect(LosProgressContract.mark({ losId: id, confidence: null, ask: true, note: "x".repeat(121) }, c).ok).toBe(false);
  });
});
