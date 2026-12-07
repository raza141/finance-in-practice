import { CalcError } from "./CalcError";

export type DeprMethod = "sl" | "syd" | "db" | "dbx";

export interface DeprInputs {
  method: DeprMethod;
  /** Declining-balance rate in % (200 = double declining). */
  db: number;
  life: number;
  /** Starting month: 1 = 1 January, 3.5 = mid-March; the first year counts (13 − M01) / 12 of a year. */
  m01: number;
  cst: number;
  sal: number;
  yr: number;
}

/**
 * The DEPR worksheet: depreciation for calendar year YR, the book value left (RBV) and what is still to depreciate
 * (RDV = RBV − SAL). A first part-year from M01 shifts every later year, and a fractional LIFE ends in a part-year.
 */
export class Depreciation {
  static readonly METHODS: readonly DeprMethod[] = ["sl", "syd", "db", "dbx"];
  static readonly LABEL: Record<DeprMethod, string> = { sl: "SL", syd: "SYD", db: "DB", dbx: "DBX" };

  static year(p: DeprInputs): { dep: number; rbv: number; rdv: number } {
    if (!(p.life > 0) || !(p.m01 >= 1 && p.m01 < 13) || !Number.isInteger(p.yr) || p.yr < 1) throw new CalcError(4);
    const first = (13 - p.m01) / 12;
    const total = p.cst - p.sal;
    let rbv = p.cst;
    let dep = 0;
    for (let k = 1; k <= p.yr; k++) {
      // Asset-time covered by calendar year k, cut at the end of the life.
      const from = Math.min(k === 1 ? 0 : first + k - 2, p.life);
      const to = Math.min(first + k - 1, p.life);
      dep = Depreciation.amount(p, total, rbv, from, to);
      dep = Math.max(0, Math.min(dep, rbv - p.sal));
      rbv -= dep;
    }
    return { dep, rbv, rdv: rbv - p.sal };
  }

  private static amount(p: DeprInputs, total: number, rbv: number, from: number, to: number): number {
    const span = to - from;
    if (span <= 0) return 0;
    if (p.method === "sl") return (total * span) / p.life;
    if (p.method === "syd") return Depreciation.sumOfYears(p.life, total, from, to);
    const declining = (rbv * (p.db / 100) * span) / p.life;
    if (p.method === "db") return declining;
    // DBX: switch to straight line over the life left once that gives more.
    return Math.max(declining, ((rbv - p.sal) * span) / (p.life - from));
  }

  /**
   * Sum-of-the-years'-digits with a fractional life L = W + F: SYD = (W + 1)(W + 2F) / 2. Asset year i (≤ W) weighs
   * L − i + 1; a final part-year weighs F. Calendar years take each asset year pro rata.
   */
  private static sumOfYears(life: number, total: number, from: number, to: number): number {
    const whole = Math.floor(life);
    const part = life - whole;
    const syd = ((whole + 1) * (whole + 2 * part)) / 2;
    let sum = 0;
    for (let i = Math.floor(from) + 1; i - 1 < to; i++) {
      const start = Math.max(from, i - 1);
      const end = Math.min(to, i, life);
      if (end <= start) continue;
      // A full asset year's share per unit of time; the final part-year spreads its F weight over F of time.
      const rate = i <= whole ? (life - i + 1) / syd : 1 / syd;
      sum += total * rate * (end - start);
    }
    return sum;
  }
}
