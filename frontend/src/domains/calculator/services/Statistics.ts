import { CalcError } from "./CalcError";

export type StatMode = "lin" | "ln" | "exp" | "pwr" | "1v";

/** One DATA row: X and Y (in 1-V, Y is how many times X occurs). */
export interface DataPoint {
  x: number;
  y: number;
}

export interface StatSummary {
  n: number;
  xMean: number;
  sx: number;
  ox: number;
  yMean: number;
  sy: number;
  oy: number;
  a: number;
  b: number;
  r: number;
  sumX: number;
  sumX2: number;
  sumY: number;
  sumY2: number;
  sumXY: number;
}

/**
 * The STAT worksheet. 1-V treats Y as a frequency. The two-variable models fit by least squares on transformed data,
 * as the BA II Plus does: Ln uses ln x, EXP ln y, PWR both, and the statistics shown are of the transformed values.
 */
export class Statistics {
  static readonly MAX_POINTS = 50;
  static readonly MODES: readonly StatMode[] = ["lin", "ln", "exp", "pwr", "1v"];
  static readonly LABEL: Record<StatMode, string> = { lin: "LIN", ln: "Ln", exp: "EXP", pwr: "PWR", "1v": "1-V" };

  static summary(points: readonly DataPoint[], mode: StatMode): StatSummary {
    const log = (v: number) => {
      if (!(v > 0)) throw new CalcError(2);
      return Math.log(v);
    };
    const rows =
      mode === "1v"
        ? points.map((p) => {
            if (!Number.isInteger(p.y) || p.y < 1) throw new CalcError(4);
            return { u: p.x, w: 0, f: p.y };
          })
        : points.map((p) => ({ u: mode === "ln" || mode === "pwr" ? log(p.x) : p.x, w: mode === "exp" || mode === "pwr" ? log(p.y) : p.y, f: 1 }));
    let n = 0, sumX = 0, sumX2 = 0, sumY = 0, sumY2 = 0, sumXY = 0;
    for (const { u, w, f } of rows) {
      n += f;
      sumX += f * u;
      sumX2 += f * u * u;
      sumY += w;
      sumY2 += w * w;
      sumXY += u * w;
    }
    const sxx = sumX2 - (sumX * sumX) / n;
    const syy = sumY2 - (sumY * sumY) / n;
    const sxy = sumXY - (sumX * sumY) / n;
    const slope = sxy / sxx;
    const intercept = sumY / n - slope * (sumX / n);
    const exp = mode === "exp" || mode === "pwr";
    return {
      n,
      xMean: sumX / n,
      sx: Math.sqrt(sxx / (n - 1)),
      ox: Math.sqrt(sxx / n),
      yMean: sumY / n,
      sy: Math.sqrt(syy / (n - 1)),
      oy: Math.sqrt(syy / n),
      a: exp ? Math.exp(intercept) : intercept,
      b: mode === "exp" ? Math.exp(slope) : slope,
      r: sxy / Math.sqrt(sxx * syy),
      sumX,
      sumX2,
      sumY,
      sumY2,
      sumXY,
    };
  }

  /** Y' for a given X' on the fitted line or curve. */
  static predictY({ a, b }: StatSummary, mode: StatMode, x: number): number {
    if (mode === "ln") return a + b * Math.log(x);
    if (mode === "exp") return a * b ** x;
    if (mode === "pwr") return a * x ** b;
    return a + b * x;
  }

  /** X' for a given Y'. */
  static predictX({ a, b }: StatSummary, mode: StatMode, y: number): number {
    if (mode === "ln") return Math.exp((y - a) / b);
    if (mode === "exp") return Math.log(y / a) / Math.log(b);
    if (mode === "pwr") return (y / a) ** (1 / b);
    return (y - a) / b;
  }
}
