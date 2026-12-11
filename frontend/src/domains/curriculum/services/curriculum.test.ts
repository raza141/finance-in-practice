import { describe, expect, it } from "vitest";

import type { CurriculumData } from "../types";
import { Curriculum } from "./Curriculum";
import { LosProgressContract } from "./LosProgressContract";

/**
 * Made-up text only: the real LOS are CFA Institute's and never enter this public repo. The real data's checks
 * (counts, no mid-sentence splits) run in scripts/curriculum/extract-cfa-l2.mts and extract-cfa-l3.mts, which refuse to write bad data.
 */
const DATA: CurriculumData = {
  program: "CFA Level II",
  year: 2027,
  source: "test",
  subjects: [
    {
      code: "FSA",
      name: "Financial Statement Analysis",
      weightMin: 10,
      weightMax: 15,
    },
    { code: "EQ", name: "Equities", weightMin: 10, weightMax: 15 },
    { code: "QM", name: "Quantitative Methods", weightMin: 5, weightMax: 10 },
  ],
  readings: [
    {
      n: 7,
      subject: "FSA",
      title: "Reading seven",
      los: [{ id: "7a", text: "describe the first thing" }],
    },
    {
      n: 17,
      subject: "EQ",
      title: "Reading seventeen",
      los: [{ id: "17a", text: "describe, calculate, and interpret a value" }],
    },
    {
      n: 41,
      subject: "ETH",
      title: "Standard I",
      todo: "TODO_OFFICIAL_2027_LOS",
      los: [],
    },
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
    expect(
      Curriculum.isCalculation({
        id: "x",
        text: "explain, calculate, and compare two made-up numbers",
      }),
    ).toBe(true);
    expect(
      Curriculum.isCalculation({
        id: "x",
        text: "explain how to Estimate the beta",
      }),
    ).toBe(true);
    expect(
      Curriculum.isCalculation({ id: "x", text: "use it to forecast rates" }),
    ).toBe(true);
    expect(
      Curriculum.isCalculation({
        id: "x",
        text: "describe the calculation of beta",
      }),
    ).toBe(false);
  });

  it("fits a reading to its study log module by topic code", () => {
    expect(c.readingFits("L2.2027.7", "Financial Statement Analysis")).toBe(
      true,
    );
    expect(c.readingFits("L2.2027.7", "Equity Investments")).toBe(false);
    expect(c.readingFits("L2.2027.17", "Equity Investments")).toBe(true);
    expect(c.readingFits("L2.2027.99", "Equity Investments")).toBe(false);
  });

  it("rolls logged minutes up by reading and by subject", () => {
    const up = c.rollup([
      { topic: "Equity Investments", readingId: "L2.2027.17", minutes: 60 },
      { topic: "Equity Investments", readingId: null, minutes: 30 },
      {
        topic: "Financial Statement Analysis",
        readingId: "L2.2027.7",
        minutes: 45,
      },
      {
        topic: "Financial Statement Analysis",
        readingId: "L2.2026.7",
        minutes: 10,
      },
      { topic: null, readingId: null, minutes: 180 },
    ]);
    expect(up).toEqual({
      reading: { 17: 60, 7: 45 },
      subject: { EQ: 90, FSA: 55 },
      eoc: {},
      last: {},
    });
    expect(c.moduleOf("EQ")).toBe("Equity Investments");
  });

  it("judges time against weight only past 10 hours, and only outside the range", () => {
    expect(c.weightShares({ QM: 500 }).every((s) => s.status === null)).toBe(
      true,
    );
    const shares = c.weightShares({ QM: 300, FSA: 360, EQ: 2340 });
    const by = (code: string) => shares.find((s) => s.code === code)!;
    expect(by("QM")).toMatchObject({ percent: 10, status: null }); // 300 of 3000, inside 5–10
    expect(by("FSA")).toMatchObject({ percent: 12, status: null }); // inside 10–15
    expect(by("EQ").status).toBe("over"); // 78%
    expect(
      c.weightShares({ QM: 600 }).find((s) => s.code === "FSA")?.status,
    ).toBe("under"); // 0%
  });
});

/** Level III: subjects are named as the study log's modules (StudyGoalContract.LEVEL_III_MODULES). */
const L3 = new Curriculum({
  program: "CFA Level III",
  level: 3,
  year: 2027,
  source: "test",
  subjects: [
    { code: "AA", name: "Asset Allocation", weightMin: 15, weightMax: 20 },
    {
      code: "PMP",
      name: "Portfolio Management Pathway",
      weightMin: 30,
      weightMax: 35,
    },
  ],
  readings: [
    {
      n: 4,
      subject: "AA",
      title: "Reading four",
      los: [{ id: "4a", text: "recommend a made-up mix" }],
    },
    {
      n: 29,
      subject: "PMP",
      title: "Reading twenty-nine",
      los: [{ id: "29a", text: "compare two made-up indexes" }],
    },
  ],
});

describe("Curriculum, Level III", () => {
  it("prefixes ids with its level and maps subjects to the study log's modules", () => {
    expect(L3.readingId(L3.readings[0])).toBe("L3.2027.4");
    expect(L3.los("L3.2027.29a")?.reading.n).toBe(29);
    expect(L3.los("L2.2027.29a")).toBeUndefined();
    expect(L3.losId(L3.readings[1].los[0])).toMatch(Curriculum.LOS_ID);
    expect(Curriculum.idOf("L3.2027.29a")).toBe("L3.2027");
    expect(L3.moduleOf("PMP")).toBe("Portfolio Management Pathway");
    expect(L3.readingFits("L3.2027.29", "Portfolio Management Pathway")).toBe(
      true,
    );
    expect(L3.readingFits("L3.2027.29", "Asset Allocation")).toBe(false);
    expect(L3.readingFits("L2.2027.29", "Portfolio Management Pathway")).toBe(
      false,
    );
  });

  it("rolls time up under the volume names", () => {
    const up = L3.rollup([
      { topic: "Asset Allocation", readingId: "L3.2027.4", minutes: 50 },
      { topic: "Portfolio Management Pathway", readingId: null, minutes: 20 },
      { topic: "Private Wealth Pathway", readingId: null, minutes: 15 },
    ]);
    expect(up).toEqual({
      reading: { 4: 50 },
      subject: { AA: 50, PMP: 20 },
      eoc: {},
      last: {},
    });
  });

  it("counts EOC questions done on a reading from the log", () => {
    const up = L3.rollup([
      {
        topic: "Asset Allocation",
        readingId: "L3.2027.4",
        minutes: 30,
        kind: "eoc",
        attempted: 12,
        correct: 9,
      },
      {
        topic: "Asset Allocation",
        readingId: "L3.2027.4",
        minutes: 20,
        kind: "eoc",
        attempted: 8,
        correct: 7,
      },
      {
        topic: "Asset Allocation",
        readingId: "L3.2027.4",
        minutes: 20,
        kind: "questions",
        attempted: 30,
        correct: 20,
      },
      {
        topic: "Asset Allocation",
        readingId: null,
        minutes: 20,
        kind: "eoc",
        attempted: 5,
        correct: 5,
      },
    ]);
    expect(up.eoc).toEqual({ 4: { attempted: 20, correct: 16 } });
  });

  it("keeps the last day each reading was studied", () => {
    const up = L3.rollup([
      {
        topic: "Asset Allocation",
        readingId: "L3.2027.4",
        minutes: 30,
        date: "2026-12-01",
      },
      {
        topic: "Asset Allocation",
        readingId: "L3.2027.4",
        minutes: 20,
        date: "2026-12-07",
      },
      {
        topic: "Asset Allocation",
        readingId: "L3.2027.4",
        minutes: 20,
        date: "2026-11-20",
      },
      {
        topic: "Asset Allocation",
        readingId: null,
        minutes: 20,
        date: "2026-12-09",
      },
    ]);
    expect(up.last).toEqual({ 4: "2026-12-07" });
  });

  it("takes a reading's EOC total as a whole number, or empty to clear", () => {
    expect(
      LosProgressContract.eocTotal({ readingId: "L3.2027.4", total: 60 }, L3),
    ).toEqual({ ok: true, value: { readingId: "L3.2027.4", total: 60 } });
    expect(
      LosProgressContract.eocTotal({ readingId: "L3.2027.4", total: null }, L3),
    ).toEqual({ ok: true, value: { readingId: "L3.2027.4", total: null } });
    expect(
      LosProgressContract.eocTotal({ readingId: "L3.2027.4", total: 0 }, L3).ok,
    ).toBe(false);
    expect(
      LosProgressContract.eocTotal({ readingId: "L3.2027.4", total: 2.5 }, L3)
        .ok,
    ).toBe(false);
    expect(
      LosProgressContract.eocTotal({ readingId: "L3.2027.4", total: 1000 }, L3)
        .ok,
    ).toBe(false);
    expect(
      LosProgressContract.eocTotal({ readingId: "L3.2027.99", total: 10 }, L3)
        .ok,
    ).toBe(false);
  });
});

describe("LosProgressContract", () => {
  const id = "L2.2027.7a";

  it("takes a confidence, an ask and a one-line note", () => {
    expect(
      LosProgressContract.mark(
        {
          losId: id,
          confidence: "weak",
          ask: true,
          note: "  the  F-test\nagain ",
        },
        c,
      ),
    ).toEqual({
      ok: true,
      value: {
        losId: id,
        confidence: "weak",
        ask: true,
        note: "the F-test again",
      },
    });
    expect(
      LosProgressContract.mark(
        { losId: id, confidence: "", ask: false, note: "dropped" },
        c,
      ),
    ).toEqual({
      ok: true,
      value: { losId: id, confidence: null, ask: false, note: null },
    });
  });

  it("refuses what the browser could fake", () => {
    expect(
      LosProgressContract.mark(
        { losId: "L2.2027.99a", confidence: null, ask: false, note: null },
        c,
      ).ok,
    ).toBe(false);
    expect(
      LosProgressContract.mark(
        { losId: id, confidence: "amber", ask: false, note: null },
        c,
      ).ok,
    ).toBe(false);
    expect(
      LosProgressContract.mark(
        { losId: id, confidence: null, ask: "yes", note: null },
        c,
      ).ok,
    ).toBe(false);
    expect(
      LosProgressContract.mark(
        { losId: id, confidence: null, ask: true, note: "x".repeat(121) },
        c,
      ).ok,
    ).toBe(false);
  });

  it("takes a reading's notes, removes them when empty, and checks their exhibits", () => {
    const readingId = "L2.2027.17";
    expect(
      LosProgressContract.readingNote(
        { readingId, body: "  **Class 1**\r\n\n$P_0 = 20$  " },
        c,
      ),
    ).toEqual({
      ok: true,
      value: { readingId, body: "**Class 1**\n\n$P_0 = 20$" },
    });
    expect(
      LosProgressContract.readingNote({ readingId, body: "  " }, c),
    ).toEqual({ ok: true, value: { readingId, body: null } });
    expect(
      LosProgressContract.readingNote(
        { readingId: "L2.2027.99", body: "text" },
        c,
      ).ok,
    ).toBe(false);
    expect(
      LosProgressContract.readingNote(
        { readingId, body: "Figure: ../secret.svg" },
        c,
      ).ok,
    ).toBe(false);
    expect(
      LosProgressContract.readingNote(
        { readingId, body: "x".repeat(LosProgressContract.MAX_NOTES + 1) },
        c,
      ).ok,
    ).toBe(false);
  });
});
