import { CalcError } from "./CalcError";
import { Solver } from "./Solver";

/** One Cnn row of the CF worksheet: an amount repeated `count` (Fnn) periods in a row. */
export interface CashFlow {
  amount: number;
  count: number;
}

/** CF worksheet math: NPV at a rate in percent, IRR in percent. */
export class CashFlows {
  static readonly MAX_FLOWS = 24;

  static npv(ratePct: number, cf0: number, flows: readonly CashFlow[]): number {
    return CashFlows.npvAt(ratePct / 100, cf0, flows);
  }

  static irr(cf0: number, flows: readonly CashFlow[]): number {
    const signs = [cf0, ...flows.map((f) => f.amount)].filter((v) => v !== 0).map(Math.sign);
    if (!signs.includes(1) || !signs.includes(-1)) throw new CalcError(5);
    return 100 * Solver.root((r) => CashFlows.npvAt(r, cf0, flows), 0.1, -0.999999, 1e4);
  }

  private static npvAt(r: number, cf0: number, flows: readonly CashFlow[]): number {
    let total = cf0;
    let t = 0;
    for (const { amount, count } of flows) {
      for (let k = 0; k < count; k++) total += amount / (1 + r) ** ++t;
    }
    return total;
  }
}
