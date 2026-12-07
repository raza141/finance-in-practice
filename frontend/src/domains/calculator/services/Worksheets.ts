import type { CalcState, WorksheetId } from "../types";
import { Amortization } from "./Amortization";
import { BondMath, type BondInputs } from "./BondMath";
import { CalcError } from "./CalcError";
import { CashFlows } from "./CashFlows";
import { DateMath } from "./DateMath";
import { Depreciation } from "./Depreciation";
import { InterestConversion } from "./InterestConversion";
import { Statistics, type StatSummary } from "./Statistics";
import { TimeValue } from "./TimeValue";

/**
 * enter: key a value + ENTER. compute: CPT. both: either. auto: shown already computed.
 * set: 2ND SET flips between options (the label is the option). date: keyed as MM.DDYY.
 */
export type VarKind = "enter" | "compute" | "both" | "auto" | "set" | "date";

export interface WsVar {
  key: string;
  label: string;
  kind: VarKind;
  /** A keyed date that CPT can also compute (DATE worksheet). */
  cpt?: boolean;
}

export interface Worksheet {
  vars(s: CalcState): WsVar[];
  get(s: CalcState, key: string): number;
  set?(s: CalcState, key: string, value: number): void;
  compute?(s: CalcState, key: string): number;
  toggle?(s: CalcState, key: string): void;
  clear(s: CalcState): void;
}

const BOND_DEFAULT_DATE = Date.UTC(1990, 11, 31);
const v = (key: string, label: string, kind: VarKind): WsVar => ({ key, label, kind });
const positive = (x: number) => {
  if (!(x > 0)) throw new CalcError(4);
  return x;
};
const periodCount = (x: number) => {
  if (!Number.isInteger(x) || x < 1 || x > 9999) throw new CalcError(4);
  return x;
};
const two = (n: number) => String(n).padStart(2, "0");
const finite = (x: number) => {
  if (!Number.isFinite(x)) throw new CalcError(1);
  return x;
};
const next = <T,>(list: readonly T[], at: T) => list[(list.indexOf(at) + 1) % list.length];
/** STAT keys → summary fields; 1-V shows only the X ones. */
const STAT_ONE: [string, string, keyof StatSummary][] = [
  ["n", "n", "n"],
  ["xm", "x̄", "xMean"],
  ["sx", "Sx", "sx"],
  ["ox", "σx", "ox"],
];
const STAT_TWO: [string, string, keyof StatSummary][] = [
  ["ym", "ȳ", "yMean"],
  ["sy", "Sy", "sy"],
  ["oy", "σy", "oy"],
  ["a", "a", "a"],
  ["b", "b", "b"],
  ["r", "r", "r"],
];
const STAT_SUMS: [string, string, keyof StatSummary][] = [
  ["sumx", "Σx", "sumX"],
  ["sumx2", "Σx²", "sumX2"],
  ["sumy", "Σy", "sumY"],
  ["sumy2", "Σy²", "sumY2"],
  ["sumxy", "Σxy", "sumXY"],
];
const STAT_FIELD = new Map([...STAT_ONE, ...STAT_TWO, ...STAT_SUMS].map(([key, , field]) => [key, field]));
const tvmInputs = (s: CalcState) => ({ ...s.tvm, py: s.py, cy: s.cy, bgn: s.bgn });
const bondInputs = (s: CalcState): BondInputs => ({ sdt: s.bond.sdt, rdt: s.bond.rdt, cpn: s.bond.cpn, rv: s.bond.rv, act: s.bond.act, freq: s.bond.freq });

/** The prompted worksheets, each a list of variables you step through with ↑ ↓. */
export class Worksheets {
  static readonly DEFAULT_FORMAT: CalcState["fmt"] = { dec: 4, aos: false, rad: false, eurDate: false, eurSep: false };

  static readonly ALL: Record<WorksheetId, Worksheet> = {
    py: {
      vars: () => [v("py", "P/Y", "enter"), v("cy", "C/Y", "enter")],
      get: (s, key) => (key === "py" ? s.py : s.cy),
      set: (s, key, x) => {
        if (key === "py") s.py = s.cy = positive(x);
        else s.cy = positive(x);
      },
      clear: (s) => {
        s.py = s.cy = 1;
      },
    },
    bgn: {
      vars: (s) => [v("mode", s.bgn ? "BGN" : "END", "set")],
      get: () => 0,
      toggle: (s) => {
        s.bgn = !s.bgn;
      },
      clear: (s) => {
        s.bgn = false;
      },
    },
    cf: {
      vars: (s) => {
        const list = [v("cf0", "CF0", "enter")];
        s.flows.forEach((_, j) => list.push(v(`c${j + 1}`, `C${String(j + 1).padStart(2, "0")}`, "enter"), v(`f${j + 1}`, `F${String(j + 1).padStart(2, "0")}`, "enter")));
        if (s.flows.length < CashFlows.MAX_FLOWS) list.push(v(`c${s.flows.length + 1}`, `C${String(s.flows.length + 1).padStart(2, "0")}`, "enter"));
        return list;
      },
      get: (s, key) => {
        if (key === "cf0") return s.cf0;
        const flow = s.flows[Number(key.slice(1)) - 1];
        if (key[0] === "f") return flow?.count ?? 1;
        return flow?.amount ?? 0;
      },
      set: (s, key, x) => {
        if (key === "cf0") {
          s.cf0 = x;
          return;
        }
        const j = Number(key.slice(1)) - 1;
        if (key[0] === "f") s.flows[j].count = periodCount(x);
        else if (j === s.flows.length) s.flows.push({ amount: x, count: 1 });
        else s.flows[j].amount = x;
      },
      clear: (s) => {
        s.cf0 = 0;
        s.flows = [];
      },
    },
    npv: {
      vars: () => [v("i", "I", "enter"), v("npv", "NPV", "compute")],
      get: (s, key) => (key === "i" ? s.npvRate : s.npv),
      set: (s, _key, x) => {
        s.npvRate = x;
      },
      compute: (s) => (s.npv = CashFlows.npv(s.npvRate, s.cf0, s.flows)),
      clear: (s) => {
        s.npvRate = 0;
        s.npv = 0;
      },
    },
    irr: {
      vars: () => [v("irr", "IRR", "compute")],
      get: (s) => s.irr,
      compute: (s) => (s.irr = CashFlows.irr(s.cf0, s.flows)),
      clear: (s) => {
        s.irr = 0;
      },
    },
    amort: {
      vars: () => [v("p1", "P1", "enter"), v("p2", "P2", "enter"), v("bal", "BAL", "auto"), v("prn", "PRN", "auto"), v("int", "INT", "auto")],
      get: (s, key) => {
        if (key === "p1" || key === "p2") return s.amort[key];
        return Amortization.range(tvmInputs(s), s.amort.p1, s.amort.p2, s.fmt.dec)[key as "bal" | "prn" | "int"];
      },
      set: (s, key, x) => {
        s.amort[key as "p1" | "p2"] = periodCount(x);
      },
      // CPT on P1 or P2 moves on to the next block of the same length.
      compute: (s, key) => {
        const length = s.amort.p2 - s.amort.p1 + 1;
        s.amort = { p1: s.amort.p2 + 1, p2: s.amort.p2 + length };
        return s.amort[key as "p1" | "p2"];
      },
      clear: (s) => {
        s.amort = { p1: 1, p2: 1 };
      },
    },
    iconv: {
      vars: () => [v("nom", "NOM", "both"), v("eff", "EFF", "both"), v("cy", "C/Y", "enter")],
      get: (s, key) => s.iconv[key as "nom" | "eff" | "cy"],
      set: (s, key, x) => {
        s.iconv[key as "nom" | "eff" | "cy"] = key === "cy" ? positive(x) : x;
      },
      compute: (s, key) =>
        key === "eff" ? (s.iconv.eff = InterestConversion.effective(s.iconv.nom, s.iconv.cy)) : (s.iconv.nom = InterestConversion.nominal(s.iconv.eff, s.iconv.cy)),
      clear: (s) => {
        s.iconv.nom = 0;
        s.iconv.eff = 0;
      },
    },
    bond: {
      vars: (s) => [
        v("sdt", "SDT", "date"),
        v("cpn", "CPN", "enter"),
        v("rdt", "RDT", "date"),
        v("rv", "RV", "enter"),
        v("dc", s.bond.act ? "ACT" : "360", "set"),
        v("freq", s.bond.freq === 2 ? "2/Y" : "1/Y", "set"),
        v("yld", "YLD", "both"),
        v("pri", "PRI", "both"),
        v("ai", "AI", "auto"),
      ],
      get: (s, key) => (key === "ai" ? BondMath.price(bondInputs(s), s.bond.yld).ai : (s.bond[key as "sdt" | "cpn" | "rdt" | "rv" | "yld" | "pri"] as number)),
      set: (s, key, x) => {
        if (key === "sdt" || key === "rdt") s.bond[key] = BondMath.parseDate(x, s.fmt.eurDate);
        else if ((key === "cpn" || key === "rv") && x < 0) throw new CalcError(4);
        else s.bond[key as "cpn" | "rv" | "yld" | "pri"] = x;
      },
      compute: (s, key) => {
        if (key === "pri") return (s.bond.pri = BondMath.price(bondInputs(s), s.bond.yld).pri);
        return (s.bond.yld = BondMath.yield(bondInputs(s), s.bond.pri).yld);
      },
      toggle: (s, key) => {
        if (key === "dc") s.bond.act = !s.bond.act;
        else s.bond.freq = s.bond.freq === 2 ? 1 : 2;
      },
      clear: (s) => {
        s.bond = Worksheets.defaultBond();
      },
    },
    format: {
      vars: (s) => [
        v("dec", "DEC", "enter"),
        v("rad", s.fmt.rad ? "RAD" : "DEG", "set"),
        v("eurDate", s.fmt.eurDate ? "EUR date" : "US date", "set"),
        v("eurSep", s.fmt.eurSep ? "EUR 1.000,00" : "US 1,000.00", "set"),
        v("aos", s.fmt.aos ? "AOS" : "Chn", "set"),
      ],
      get: (s) => s.fmt.dec,
      set: (s, _key, x) => {
        if (!Number.isInteger(x) || x < 0 || x > 9) throw new CalcError(4);
        s.fmt.dec = x;
      },
      toggle: (s, key) => {
        const flag = key as "rad" | "eurDate" | "eurSep" | "aos";
        s.fmt[flag] = !s.fmt[flag];
      },
      clear: (s) => {
        s.fmt = { ...Worksheets.DEFAULT_FORMAT };
      },
    },
    data: {
      vars: (s) => {
        const list = s.data.flatMap((_, j) => [v(`x${j + 1}`, `X${two(j + 1)}`, "enter"), v(`y${j + 1}`, `Y${two(j + 1)}`, "enter")]);
        if (s.data.length < Statistics.MAX_POINTS) list.push(v(`x${s.data.length + 1}`, `X${two(s.data.length + 1)}`, "enter"));
        return list;
      },
      get: (s, key) => {
        const point = s.data[Number(key.slice(1)) - 1];
        return key[0] === "x" ? (point?.x ?? 0) : (point?.y ?? 1);
      },
      // A new X starts its Y at 1, so one-variable data needs no Y keyed.
      set: (s, key, x) => {
        const j = Number(key.slice(1)) - 1;
        if (key[0] === "y") s.data[j].y = x;
        else if (j === s.data.length) s.data.push({ x, y: 1 });
        else s.data[j].x = x;
      },
      clear: (s) => {
        s.data = [];
      },
    },
    stat: {
      vars: (s) => {
        const one = s.stat.mode === "1v";
        return [
          v("mode", Statistics.LABEL[s.stat.mode], "set"),
          ...STAT_ONE.map(([key, label]) => v(key, label, "auto")),
          ...(one ? [] : [...STAT_TWO.map(([key, label]) => v(key, label, "auto")), v("xp", "X'", "both"), v("yp", "Y'", "both")]),
          ...STAT_SUMS.slice(0, one ? 2 : 5).map(([key, label]) => v(key, label, "auto")),
        ];
      },
      get: (s, key) => {
        if (key === "mode") return 0;
        if (key === "xp" || key === "yp") return s.stat[key];
        return finite(Statistics.summary(s.data, s.stat.mode)[STAT_FIELD.get(key)!]);
      },
      set: (s, key, x) => {
        s.stat[key as "xp" | "yp"] = x;
      },
      compute: (s, key) => {
        const sum = Statistics.summary(s.data, s.stat.mode);
        if (key === "yp") return (s.stat.yp = finite(Statistics.predictY(sum, s.stat.mode, s.stat.xp)));
        return (s.stat.xp = finite(Statistics.predictX(sum, s.stat.mode, s.stat.yp)));
      },
      toggle: (s) => {
        s.stat.mode = next(Statistics.MODES, s.stat.mode);
      },
      clear: (s) => {
        s.stat = { mode: s.stat.mode, xp: 0, yp: 0 };
      },
    },
    depr: {
      vars: (s) => [
        v("method", Depreciation.LABEL[s.depr.method], "set"),
        v("life", "LIFE", "enter"),
        v("m01", "M01", "enter"),
        ...(s.depr.method === "db" || s.depr.method === "dbx" ? [v("db", "DB", "enter")] : []),
        v("cst", "CST", "enter"),
        v("sal", "SAL", "enter"),
        // CPT on YR moves on to the next year.
        v("yr", "YR", "both"),
        v("dep", "DEP", "auto"),
        v("rbv", "RBV", "auto"),
        v("rdv", "RDV", "auto"),
      ],
      get: (s, key) => {
        if (key === "dep" || key === "rbv" || key === "rdv") return Depreciation.year(s.depr)[key];
        return key === "method" ? 0 : s.depr[key as "life" | "m01" | "db" | "cst" | "sal" | "yr"];
      },
      set: (s, key, x) => {
        if (key === "yr") s.depr.yr = periodCount(x);
        else if (key === "life" || key === "db") s.depr[key] = positive(x);
        else if (key === "m01" && !(x >= 1 && x < 13)) throw new CalcError(4);
        else s.depr[key as "m01" | "cst" | "sal"] = x;
      },
      compute: (s) => (s.depr.yr += 1),
      toggle: (s) => {
        s.depr.method = next(Depreciation.METHODS, s.depr.method);
      },
      clear: (s) => {
        s.depr = Worksheets.defaultDepr();
      },
    },
    date: {
      vars: (s) => [
        { ...v("dt1", "DT1", "date"), cpt: true },
        { ...v("dt2", "DT2", "date"), cpt: true },
        v("dbd", "DBD", "both"),
        v("dc", s.date.act ? "ACT" : "360", "set"),
      ],
      get: (s, key) => s.date[key as "dt1" | "dt2" | "dbd"],
      set: (s, key, x) => {
        if (key === "dbd") s.date.dbd = x;
        else s.date[key as "dt1" | "dt2"] = BondMath.parseDate(x, s.fmt.eurDate);
      },
      compute: (s, key) => {
        const d = s.date;
        if (key === "dbd") return (d.dbd = DateMath.days(d.dt1, d.dt2, d.act));
        if (key === "dt2") return (d.dt2 = DateMath.shift(d.dt1, d.dbd, d.act));
        return (d.dt1 = DateMath.shift(d.dt2, -d.dbd, d.act));
      },
      toggle: (s) => {
        s.date.act = !s.date.act;
      },
      clear: (s) => {
        s.date = Worksheets.defaultDate();
      },
    },
    reset: {
      vars: () => [v("rst", "RST ?", "enter")],
      get: () => 0,
      clear: () => {},
    },
  };

  static defaultDate(): CalcState["date"] {
    return { dt1: BOND_DEFAULT_DATE, dt2: BOND_DEFAULT_DATE, dbd: 0, act: true };
  }

  static defaultDepr(): CalcState["depr"] {
    return { method: "sl", db: 200, life: 1, m01: 1, cst: 0, sal: 0, yr: 1 };
  }

  static defaultBond(): CalcState["bond"] {
    return { sdt: BOND_DEFAULT_DATE, cpn: 0, rdt: BOND_DEFAULT_DATE, rv: 100, act: true, freq: 2, yld: 0, pri: 0 };
  }

  /** Used by the TVM keys; kept here so every engine call goes through one place. */
  static solveTvm(s: CalcState, key: "n" | "iy" | "pv" | "pmt" | "fv"): number {
    return TimeValue.solve(key, tvmInputs(s));
  }
}
