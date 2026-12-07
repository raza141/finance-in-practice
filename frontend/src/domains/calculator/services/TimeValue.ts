import { CalcError } from "./CalcError";
import { Solver } from "./Solver";

export type TvmVar = "n" | "iy" | "pv" | "pmt" | "fv";

export interface TvmInputs {
  n: number;
  iy: number;
  pv: number;
  pmt: number;
  fv: number;
  py: number;
  cy: number;
  bgn: boolean;
}

/** TVM worksheet math, per the BA II Plus guidebook appendix (P/Y, C/Y, END/BGN, cash-flow sign convention). */
export class TimeValue {
  /** Rate per payment period from the annual I/Y. */
  static periodicRate(iy: number, py: number, cy: number): number {
    return Math.exp((cy / py) * Math.log1p(iy / 100 / cy)) - 1;
  }

  /** Annual I/Y from a rate per payment period. */
  static annualRate(i: number, py: number, cy: number): number {
    return 100 * cy * (Math.exp((py / cy) * Math.log1p(i)) - 1);
  }

  static solve(target: TvmVar, t: TvmInputs): number {
    if (t.py <= 0 || t.cy <= 0) throw new CalcError(4);
    const value = TimeValue.compute(target, t);
    if (!Number.isFinite(value)) throw new CalcError(target === "iy" || target === "n" ? 5 : 1);
    return value;
  }

  private static compute(target: TvmVar, t: TvmInputs): number {
    const { n, pv, pmt, fv, bgn } = t;
    if (target === "iy") return TimeValue.solveRate(t);
    const i = TimeValue.periodicRate(t.iy, t.py, t.cy);
    const g = 1 + (bgn ? i : 0);
    if (i === 0) {
      // No interest: the money simply adds up.
      if (target === "n") return pmt === 0 ? Number.NaN : -(pv + fv) / pmt;
      if (target === "pv") return -(fv + pmt * n);
      if (target === "pmt") return n === 0 ? Number.NaN : -(pv + fv) / n;
      return -(pv + pmt * n);
    }
    const growth = (1 + i) ** n;
    switch (target) {
      case "n": {
        const ratio = (pmt * g - fv * i) / (pmt * g + pv * i);
        if (!(ratio > 0)) throw new CalcError(5);
        return Math.log(ratio) / Math.log1p(i);
      }
      case "pv":
        return ((pmt * g) / i - fv) / growth - (pmt * g) / i;
      case "pmt":
        return (-i / g) * (pv + (pv + fv) / (growth - 1));
      case "fv":
        return (pmt * g) / i - growth * (pv + (pmt * g) / i);
    }
  }

  /** Error 5 when PV, PMT and FV never change sign; otherwise the rate nearest zero that balances the equation. */
  private static solveRate(t: TvmInputs): number {
    const signs = [t.pv, t.pmt, t.fv].filter((v) => v !== 0).map(Math.sign);
    if (t.n <= 0 || !signs.includes(1) || !signs.includes(-1)) throw new CalcError(5);
    const balance = (i: number) => {
      if (Math.abs(i) < 1e-12) return t.pv + t.pmt * t.n + t.fv;
      const g = 1 + (t.bgn ? i : 0);
      const disc = (1 + i) ** -t.n;
      return t.pv + (t.pmt * g * (1 - disc)) / i + t.fv * disc;
    };
    const i = Solver.root(balance, 0.01, -0.999999, 1e4);
    return TimeValue.annualRate(i, t.py, t.cy);
  }
}
