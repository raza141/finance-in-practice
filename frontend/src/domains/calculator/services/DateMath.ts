import { BondMath } from "./BondMath";
import { CalcError } from "./CalcError";

const DAY = 86_400_000;
const FIRST = Date.UTC(1950, 0, 1);
const LAST = Date.UTC(2049, 11, 31);

/** The DATE worksheet: days between two dates (ACT or 30/360), or a date from the other date and the days. */
export class DateMath {
  static days(dt1: number, dt2: number, act: boolean): number {
    return act ? Math.round((dt2 - dt1) / DAY) : BondMath.days360(dt1, dt2);
  }

  /** The date `days` after `from` (before it when negative). On 30/360 the first date that count reaches. */
  static shift(from: number, days: number, act: boolean): number {
    let out = from + Math.round(days) * DAY;
    if (!act) {
      // 30/360 grows with the date but skips some counts: walk from just below the estimate to the first date that reaches it.
      out = from + (Math.round((days * 365.25) / 360) - 8) * DAY;
      for (let i = 0; i < 16 && BondMath.days360(from, out) < days; i++) out += DAY;
    }
    if (out < FIRST || out > LAST) throw new CalcError(6);
    return out;
  }
}
