import { describe, expect, it } from "vitest";

import { CalculatorMachine } from "./CalculatorMachine";
import { Depreciation, type DeprInputs } from "./Depreciation";
import { Statistics } from "./Statistics";

// Statistics: exact data, or checked independently with Python's statistics module.
describe("Statistics", () => {
  const lin = [
    { x: 1, y: 2 },
    { x: 2, y: 4.1 },
    { x: 3, y: 5.9 },
    { x: 4, y: 8.2 },
    { x: 5, y: 9.9 },
  ];

  it("LIN: a, b, r, Sy, σy", () => {
    const s = Statistics.summary(lin, "lin");
    expect(s.n).toBe(5);
    expect(s.a).toBeCloseTo(0.05, 10);
    expect(s.b).toBeCloseTo(1.99, 10);
    expect(s.r).toBeCloseTo(0.9991551337, 9);
    expect(s.sy).toBeCloseTo(3.1491268631, 9);
    expect(s.oy).toBeCloseTo(2.8166646943, 9);
    expect(Statistics.predictY(s, "lin", 10)).toBeCloseTo(19.95, 10);
    expect(Statistics.predictX(s, "lin", 19.95)).toBeCloseTo(10, 10);
  });

  it("1-V: Y is the frequency", () => {
    const s = Statistics.summary([{ x: 10, y: 2 }, { x: 20, y: 3 }], "1v");
    expect(s.n).toBe(5);
    expect(s.xMean).toBe(16);
    expect(s.sx).toBeCloseTo(Math.sqrt(30), 12);
    expect(s.ox).toBeCloseTo(Math.sqrt(24), 12);
    expect(s.sumX).toBe(80);
  });

  it("EXP and PWR recover exact curves", () => {
    const exp = Statistics.summary([1, 2, 3, 4].map((x) => ({ x, y: 2 * 1.5 ** x })), "exp");
    expect(exp.a).toBeCloseTo(2, 10);
    expect(exp.b).toBeCloseTo(1.5, 10);
    expect(exp.r).toBeCloseTo(1, 10);
    const pwr = Statistics.summary([1, 2, 3, 4].map((x) => ({ x, y: 3 * x ** 2 })), "pwr");
    expect(pwr.a).toBeCloseTo(3, 10);
    expect(pwr.b).toBeCloseTo(2, 10);
    expect(Statistics.predictX(pwr, "pwr", 75)).toBeCloseTo(5, 10);
  });

  it("Ln needs positive X: Error 2", () => {
    expect(() => Statistics.summary([{ x: 0, y: 1 }], "ln")).toThrow(expect.objectContaining({ code: 2 }));
  });
});

describe("Depreciation", () => {
  const base: DeprInputs = { method: "sl", db: 200, life: 5, m01: 1, cst: 10000, sal: 0, yr: 1 };

  it("SL, part first year (TI guidebook: 31.5 years from mid-March)", () => {
    const p = { ...base, life: 31.5, m01: 3.5, cst: 1_000_000 };
    const y1 = Depreciation.year(p);
    expect(y1.dep).toBeCloseTo(25132.28, 2);
    expect(y1.rbv).toBeCloseTo(974867.72, 2);
    expect(Depreciation.year({ ...p, yr: 2 }).dep).toBeCloseTo(31746.03, 2);
    // The life ends in a part-year: fully depreciated in year 32, nothing after.
    expect(Depreciation.year({ ...p, yr: 32 }).rbv).toBeCloseTo(0, 6);
    expect(Depreciation.year({ ...p, yr: 33 }).dep).toBe(0);
  });

  it("SYD and DB over whole years", () => {
    expect(Depreciation.year({ ...base, method: "syd", cst: 15000 }).dep).toBeCloseTo(5000, 8);
    expect(Depreciation.year({ ...base, method: "syd", cst: 15000, yr: 2 }).dep).toBeCloseTo(4000, 8);
    expect(Depreciation.year({ ...base, method: "syd", cst: 15000, yr: 5 }).rbv).toBeCloseTo(0, 8);
    expect(Depreciation.year({ ...base, method: "db" }).dep).toBeCloseTo(4000, 8);
    expect(Depreciation.year({ ...base, method: "db", yr: 2 }).dep).toBeCloseTo(2400, 8);
  });

  it("DB never goes below salvage; DBX switches to straight line", () => {
    expect(Depreciation.year({ ...base, method: "db", sal: 7000 }).dep).toBe(3000);
    // 200% DB on 10,000 over 5 years: 4,000, 2,400, 1,440, then SL on 2,160 over 2 years = 1,080 each.
    expect(Depreciation.year({ ...base, method: "dbx", yr: 4 }).dep).toBeCloseTo(1080, 8);
    expect(Depreciation.year({ ...base, method: "dbx", yr: 5 }).rbv).toBeCloseTo(0, 8);
  });
});

// Keyed as on the calculator: 2ND 7 DATA, 2ND 8 STAT, 2ND 4 DEPR.
describe("DATA, STAT and DEPR keystrokes", () => {
  const dec2 = "2nd dot 2 enter 2nd cpt";

  it("DATA then STAT: LIN fit and Y' for X' = 10", () => {
    const m = new CalculatorMachine();
    m.pressAll(`${dec2} 2nd 7 2nd ce 1 enter down 2 enter down 2 enter down 4 enter down 3 enter down 6 enter 2nd 8`);
    expect(m.view().label).toBe("LIN");
    m.pressAll("down");
    expect(m.view()).toMatchObject({ label: "n", value: "3.00" });
    m.pressAll("down down down down down down down down");
    expect(m.view()).toMatchObject({ label: "b", value: "2.00" });
    m.pressAll("down down 1 0 enter down cpt");
    expect(m.view()).toMatchObject({ label: "Y'", value: "20.00" });
  });

  it("2ND SET cycles LIN → Ln → EXP → PWR → 1-V; DEL removes a pair", () => {
    const m = new CalculatorMachine();
    m.pressAll("2nd 7 2nd ce 5 enter down down 9 enter 2nd 8 2nd enter 2nd enter 2nd enter 2nd enter");
    expect(m.view().label).toBe("1-V");
    m.pressAll("down");
    expect(m.view().value).toBe("2.0000");
    m.pressAll("2nd 7 2nd up");
    expect(m.state.data).toEqual([{ x: 9, y: 1 }]);
  });

  it("DEPR: SL year 1, then CPT on YR for year 2", () => {
    const m = new CalculatorMachine();
    m.pressAll(`${dec2} 2nd 4 2nd ce down 3 1 dot 5 enter down 3 dot 5 enter down 1 0 0 0 0 0 0 enter down 0 enter down 1 enter down`);
    expect(m.view()).toMatchObject({ label: "DEP", value: "25,132.28" });
    m.pressAll("up cpt down");
    expect(m.view()).toMatchObject({ label: "DEP", value: "31,746.03" });
  });
});

// DATE: day counts checked by hand (calendar) and with the 30/360 rule.
describe("DATE worksheet", () => {
  it("days between, ACT and 360, then DT2 from DT1 + DBD", () => {
    const m = new CalculatorMachine();
    m.pressAll("2nd 1 2nd ce 1 dot 0 1 2 6 enter down 3 dot 0 1 2 6 enter down cpt");
    expect(m.view()).toMatchObject({ label: "DBD", value: "59.0000" });
    m.pressAll("down 2nd enter up cpt");
    expect(m.view()).toMatchObject({ label: "DBD", value: "60.0000" });
    m.pressAll("down 2nd enter up 9 0 enter up cpt");
    expect(m.view()).toMatchObject({ label: "DT2", value: "04-01-2026" });
    expect(m.tapeText()).toContain("DT2 = 04-01-2026");
    m.pressAll("2nd cpt");
    expect(m.state.x).toBe(4.0126);
  });

  it("DT1 back from DT2 and DBD; leap years count", () => {
    const m = new CalculatorMachine();
    m.pressAll("2nd 1 2nd ce down 3 dot 0 1 2 4 enter down 3 1 enter up up cpt");
    expect(m.view()).toMatchObject({ label: "DT1", value: "01-30-2024" });
  });
});
