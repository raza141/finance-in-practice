import { CalcError } from "./CalcError";
import { TimeValue, type TvmInputs } from "./TimeValue";

export interface AmortResult {
  bal: number;
  prn: number;
  int: number;
}

/**
 * AMORT worksheet. Like the BA II Plus it works with PMT and each period's interest rounded to the
 * display decimals (DEC), so BAL can differ by cents from FV, which uses the unrounded payment.
 */
export class Amortization {
  static range(tvm: TvmInputs, p1: number, p2: number, dec: number): AmortResult {
    if (p1 < 1 || p2 < 1 || p1 > 9999 || p2 > 9999 || !Number.isInteger(p1) || !Number.isInteger(p2)) throw new CalcError(4);
    if (p2 < p1) throw new CalcError(2);
    const i = TimeValue.periodicRate(tvm.iy, tvm.py, tvm.cy);
    const round = (x: number) => Amortization.round(x, dec);
    const pmt = round(tvm.pmt);
    let bal = round(tvm.pv);
    let before = bal;
    for (let m = 1; m <= p2; m++) {
      if (m === p1) before = bal;
      // BGN: the first payment lands before any interest accrues.
      const interest = tvm.bgn && m === 1 ? 0 : round(i * bal);
      bal = bal + interest + pmt;
    }
    const prn = bal - before;
    return { bal: round(bal), prn: round(prn), int: round((p2 - p1 + 1) * pmt - prn) };
  }

  /** Half away from zero, like the calculator. DEC 9 means floating: no rounding. */
  static round(x: number, dec: number): number {
    if (dec >= 9) return x;
    const f = 10 ** dec;
    return (Math.sign(x) * Math.round(Math.abs(x) * f + 1e-9)) / f;
  }
}
