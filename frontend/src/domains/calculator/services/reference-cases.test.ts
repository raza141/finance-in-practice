import { describe, expect, it } from "vitest";

import { Amortization } from "./Amortization";
import { BondMath } from "./BondMath";
import { CalcError } from "./CalcError";
import { CashFlows } from "./CashFlows";
import { InterestConversion } from "./InterestConversion";
import { TimeValue, type TvmInputs } from "./TimeValue";

// Reference answers. "TI" = worked example in the TI BA II Plus guidebook; "calc" = recomputed independently
// (content-drafts/calculator-ref/ba.py) and still to be keyed on a physical unit.
const tvm = (over: Partial<TvmInputs>): TvmInputs => ({ n: 0, iy: 0, pv: 0, pmt: 0, fv: 0, py: 1, cy: 1, bgn: false, ...over });
const errorCode = (fn: () => unknown) => {
  try {
    fn();
  } catch (e) {
    return e instanceof CalcError ? e.code : e;
  }
  return null;
};

describe("TVM", () => {
  it("TI: FV of a lump sum", () => {
    expect(TimeValue.solve("fv", tvm({ n: 20, iy: 0.5, pv: -5000 }))).toBeCloseTo(5524.48, 2);
  });
  it("TI: PV of a lump sum", () => {
    expect(TimeValue.solve("pv", tvm({ n: 20, iy: 0.5, fv: 10000 }))).toBeCloseTo(-9050.63, 2);
  });
  it("TI: annuity PV in END and BGN", () => {
    expect(TimeValue.solve("pv", tvm({ n: 10, iy: 10, pmt: -20000 }))).toBeCloseTo(122891.34, 2);
    expect(TimeValue.solve("pv", tvm({ n: 10, iy: 10, pmt: -20000, bgn: true }))).toBeCloseTo(135180.48, 2);
  });
  it("TI: monthly mortgage payment, P/Y = 12", () => {
    expect(TimeValue.solve("pmt", tvm({ n: 360, iy: 5.5, pv: 75000, py: 12, cy: 12 }))).toBeCloseTo(-425.84, 2);
  });
  it("TI: quarterly payment, P/Y = 4", () => {
    expect(TimeValue.solve("pmt", tvm({ n: 120, iy: 5.5, pv: 75000, py: 4, cy: 4 }))).toBeCloseTo(-1279.82, 2);
  });
  it("TI: solve I/Y for a mortgage", () => {
    expect(TimeValue.solve("iy", tvm({ n: 360, pv: 75000, pmt: -425.84, py: 12, cy: 12 }))).toBeCloseTo(5.5, 2);
  });
  it("calc: bond yield to maturity", () => {
    expect(TimeValue.solve("iy", tvm({ n: 10, pv: -850, pmt: 60, fv: 1000 }))).toBeCloseTo(8.26, 2);
  });
  it("calc: years to double at 8%", () => {
    expect(TimeValue.solve("n", tvm({ iy: 8, pv: -1000, fv: 2000 }))).toBeCloseTo(9.01, 2);
  });
  it("calc: payments to repay a loan", () => {
    expect(TimeValue.solve("n", tvm({ iy: 5, pv: 100000, pmt: -10000 }))).toBeCloseTo(14.21, 2);
  });
  it("calc: annuity due FV (BGN)", () => {
    expect(TimeValue.solve("fv", tvm({ n: 5, iy: 6, pmt: -1000, bgn: true }))).toBeCloseTo(5975.32, 2);
  });
  it("calc: monthly payments, semiannual compounding (P/Y 12, C/Y 2)", () => {
    expect(TimeValue.solve("pmt", tvm({ n: 300, iy: 6, pv: 200000, py: 12, cy: 2 }))).toBeCloseTo(-1279.61, 2);
  });
  it("calc: semiannual bond price via TVM", () => {
    expect(TimeValue.solve("pv", tvm({ n: 20, iy: 8, pmt: 30, fv: 1000, py: 2, cy: 2 }))).toBeCloseTo(-864.1, 2);
  });
  it("Error 5 when PV, PMT and FV share a sign", () => {
    expect(errorCode(() => TimeValue.solve("iy", tvm({ n: 10, pv: -100, fv: -200 })))).toBe(5);
  });
  it("zero rate is linear", () => {
    expect(TimeValue.solve("fv", tvm({ n: 10, pv: -100, pmt: -10 }))).toBeCloseTo(200, 10);
  });
});

describe("AMORT (DEC = 2)", () => {
  const loan = tvm({ n: 360, iy: 6.125, pv: 120000, py: 12, cy: 12 });
  const withPmt = { ...loan, pmt: TimeValue.solve("pmt", loan) };
  it("TI: payment", () => expect(withPmt.pmt).toBeCloseTo(-729.13, 2));
  it("TI: periods 1–9", () => {
    expect(Amortization.range(withPmt, 1, 9, 2)).toEqual({ bal: 118928.63, prn: -1071.37, int: -5490.8 });
  });
  it("TI: periods 10–21 and 22–33", () => {
    expect(Amortization.range(withPmt, 10, 21, 2)).toEqual({ bal: 117421.6, prn: -1507.03, int: -7242.53 });
    expect(Amortization.range(withPmt, 22, 33, 2)).toEqual({ bal: 115819.62, prn: -1601.98, int: -7147.58 });
  });
  it("TI: first five years, rounded payment vs FV gap", () => {
    const l = tvm({ n: 360, iy: 7, pv: 82000, py: 12, cy: 12 });
    const p = { ...l, pmt: TimeValue.solve("pmt", l) };
    expect(p.pmt).toBeCloseTo(-545.55, 2);
    const r = Amortization.range(p, 1, 60, 2);
    expect(r.bal).toBeCloseTo(77187.72, 2);
    expect(r.int).toBeCloseTo(-27920.72, 2);
  });
  it("Error 2 when P2 < P1", () => {
    expect(errorCode(() => Amortization.range(withPmt, 5, 2, 2))).toBe(2);
  });
});

describe("Cash flows", () => {
  it("TI: uneven flows with a frequency", () => {
    const flows = [
      { amount: 3000, count: 1 },
      { amount: 4000, count: 1 },
      { amount: 5000, count: 4 },
    ];
    expect(CashFlows.npv(20, -7000, flows)).toBeCloseTo(7266.44, 2);
    expect(CashFlows.irr(-7000, flows)).toBeCloseTo(52.71, 2);
  });
  it("calc: second uneven set", () => {
    const flows = [
      { amount: 3000, count: 1 },
      { amount: 5000, count: 4 },
      { amount: 4000, count: 1 },
    ];
    expect(CashFlows.npv(20, -7000, flows)).toBeCloseTo(7625.99, 2);
    expect(CashFlows.irr(-7000, flows)).toBeCloseTo(55.63, 2);
  });
  it("Error 5 for IRR with no sign change", () => {
    expect(errorCode(() => CashFlows.irr(-100, [{ amount: -50, count: 1 }]))).toBe(5);
  });
});

describe("ICONV", () => {
  it("calc: nominal 12% monthly → effective", () => expect(InterestConversion.effective(12, 12)).toBeCloseTo(12.68, 2));
  it("calc: effective 10% quarterly → nominal", () => expect(InterestConversion.nominal(10, 4)).toBeCloseTo(9.65, 2));
});

describe("BOND", () => {
  const bond = { sdt: BondMath.parseDate(6.1204), rdt: BondMath.parseDate(12.3105), cpn: 7, rv: 100, act: false, freq: 2 as const };
  it("TI: semiannual 30/360 price and accrued interest", () => {
    const { pri, ai } = BondMath.price(bond, 8);
    expect(pri).toBeCloseTo(98.5627, 4);
    expect(ai).toBeCloseTo(3.15, 2);
  });
  it("calc: yield back from price", () => expect(BondMath.yield(bond, 98.5627).yld).toBeCloseTo(8, 3));
  it("calc: actual/actual", () => {
    const { pri, ai } = BondMath.price({ ...bond, act: true }, 8);
    expect(pri).toBeCloseTo(98.56, 2);
    expect(ai).toBeCloseTo(3.1538, 3);
  });
  it("Error 6 for an impossible date or maturity before settlement", () => {
    expect(errorCode(() => BondMath.parseDate(2.3005))).toBe(6);
    expect(errorCode(() => BondMath.price({ ...bond, rdt: bond.sdt }, 8))).toBe(6);
  });
  it("keyed dates round-trip", () => expect(BondMath.keyDate(BondMath.parseDate(6.1204))).toBe(6.1204));
});
