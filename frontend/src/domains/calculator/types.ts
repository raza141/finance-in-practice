import type { ErrorCode } from "./services/CalcError";
import type { CashFlow } from "./services/CashFlows";
import type { DeprInputs } from "./services/Depreciation";
import type { DataPoint, StatMode } from "./services/Statistics";

export type BinaryOp = "add" | "sub" | "mul" | "div" | "pow" | "npr" | "ncr";
export type WorksheetId = "py" | "bgn" | "cf" | "npv" | "irr" | "amort" | "iconv" | "bond" | "format" | "reset" | "data" | "stat" | "depr" | "date";

/** One keystroke on the tape: a number as typed, or a key (shown as a keycap). */
export interface TapeToken {
  text: string;
  key: boolean;
}

/** A run of keystrokes, closed by the answer it produced. */
export interface TapeLine {
  tokens: TapeToken[];
  result?: string;
}

export interface UndoStep {
  state: Partial<Omit<CalcState, "tape" | "undo">>;
  n: number;
  last?: TapeToken;
}

/** Everything the calculator remembers. Plain JSON, so it survives localStorage and moving between views. */
export interface CalcState {
  v: 1;
  x: number;
  entry: string | null;
  second: boolean;
  inv: boolean;
  vals: number[];
  ops: (BinaryOp | "(" | "[")[];
  afterOp: boolean;
  /** A key waiting for what follows; "sto:add" is STO + waiting for its memory number. */
  armed: "cpt" | "sto" | "rcl" | `sto:${BinaryOp}` | null;
  error: ErrorCode | null;
  /** Standard-mode label after a TVM key (e.g. "PV"), and whether its value was keyed or computed. */
  label: string | null;
  shown: "assigned" | "computed" | null;
  ans: number;
  mem: number[];
  tvm: { n: number; iy: number; pv: number; pmt: number; fv: number };
  py: number;
  cy: number;
  bgn: boolean;
  cf0: number;
  flows: CashFlow[];
  npvRate: number;
  npv: number;
  irr: number;
  amort: { p1: number; p2: number };
  iconv: { nom: number; eff: number; cy: number };
  bond: { sdt: number; cpn: number; rdt: number; rv: number; act: boolean; freq: 1 | 2; yld: number; pri: number };
  date: { dt1: number; dt2: number; dbd: number; act: boolean };
  data: DataPoint[];
  stat: { mode: StatMode; xp: number; yp: number };
  depr: Omit<DeprInputs, "yr"> & { yr: number };
  fmt: { dec: number; aos: boolean; rad: boolean; eurDate: boolean; eurSep: boolean };
  ws: { id: WorksheetId; at: number } | null;
  /** Worksheet variable last computed: shows the asterisk until an input changes. */
  computed: string | null;
  /** Inside a worksheet: the display holds a calculated or recalled number, not the variable's value. */
  loose: boolean;
  tape: TapeLine[];
  /**
   * One step per keystroke on the open tape line, so → can take the last one back: only the fields that key changed
   * (as they were), and the line's length and last keycap. Full copies would run to hundreds of KB, saved on every key.
   */
  undo: UndoStep[];
}

/** What the display shows: everything the component needs, no math. */
export interface CalcView {
  label: string;
  value: string;
  equals: boolean;
  computed: boolean;
  error: { code: ErrorCode; reason: string } | null;
  flags: { second: boolean; inv: boolean; bgn: boolean; compute: boolean; enter: boolean; set: boolean; up: boolean; down: boolean; del: boolean; ins: boolean; rad: boolean };
  /** The values that belong with what is on screen: the five TVM keys, or every value of the open worksheet. */
  registers: { key: string; label: string; value: string; current: boolean }[];
  py: number;
  cy: number;
  aos: boolean;
}
