import { CalcError } from "./CalcError";

/** ICONV worksheet: nominal ⇄ effective annual rate, both in percent, for C/Y compounding periods a year. */
export class InterestConversion {
  static effective(nominal: number, cy: number): number {
    if (cy <= 0) throw new CalcError(4);
    return 100 * ((1 + nominal / 100 / cy) ** cy - 1);
  }

  static nominal(effective: number, cy: number): number {
    if (cy <= 0) throw new CalcError(4);
    return 100 * cy * ((1 + effective / 100) ** (1 / cy) - 1);
  }
}
