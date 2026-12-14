import type { BinaryOp, CalcState, CalcView, UndoStep, WorksheetId } from "../types";
import { CalcError, type ErrorCode } from "./CalcError";
import { BondMath } from "./BondMath";
import { CashFlows } from "./CashFlows";
import { Keypad } from "./Keypad";
import { Statistics } from "./Statistics";
import { Worksheets, type WsVar } from "./Worksheets";

const TVM_KEYS = ["n", "iy", "pv", "pmt", "fv"] as const;
type TvmKey = (typeof TVM_KEYS)[number];
const TVM_LABEL: Record<TvmKey, string> = { n: "N", iy: "I/Y", pv: "PV", pmt: "PMT", fv: "FV" };
const OPENERS: Record<string, WorksheetId> = { cf: "cf", npv: "npv", irr: "irr", py: "py", bgn: "bgn", amort: "amort", iconv: "iconv", bond: "bond", format: "format", reset: "reset", data: "data", stat: "stat", depr: "depr", date: "date" };
const BINARY: Record<string, BinaryOp> = { add: "add", sub: "sub", mul: "mul", div: "div", pow: "pow", npr: "npr", ncr: "ncr" };
const TAPE_LINES = 50;
const MAX_DIGITS = 10;
const MAX_UNDO = 100;
/** Keys that put a worksheet's own value back on the display; STO, RCL and INV leave it as it is. */
const SHOWS_VARIABLE = new Set([...Object.keys(OPENERS), "enter", "up", "down", "set", "del", "ins", "cpt", "clrwork", "ce", "onoff", "quit"]);
/** STO then one of these changes a memory by the number on screen (memory arithmetic). */
const MEMORY_OPS = new Set(["add", "sub", "mul", "div", "pow"]);
const isOpen = (o: string | undefined) => o === "(" || o === "[";

/**
 * A BA II Plus-style calculator driven one key at a time. Holds plain-JSON state (see CalcState),
 * so a view can save it to localStorage and hand it to another instance.
 */
export class CalculatorMachine {
  readonly state: CalcState;

  constructor(saved?: unknown) {
    // Saved before a worksheet existed: its fields start at their defaults.
    this.state = CalculatorMachine.isState(saved) ? structuredClone({ ...CalculatorMachine.fresh(), ...saved }) : CalculatorMachine.fresh();
    // Steps saved in the first, full-copy shape are dropped.
    this.state.undo = this.state.undo.filter((u) => typeof u.n === "number");
  }

  static fresh(keep?: Pick<CalcState, "tape">): CalcState {
    return {
      v: 1,
      x: 0,
      entry: null,
      second: false,
      inv: false,
      vals: [],
      ops: [],
      afterOp: false,
      armed: null,
      error: null,
      label: null,
      shown: null,
      ans: 0,
      mem: Array(10).fill(0),
      tvm: { n: 0, iy: 0, pv: 0, pmt: 0, fv: 0 },
      py: 1,
      cy: 1,
      bgn: false,
      cf0: 0,
      flows: [],
      npvRate: 0,
      npv: 0,
      irr: 0,
      amort: { p1: 1, p2: 1 },
      iconv: { nom: 0, eff: 0, cy: 1 },
      bond: Worksheets.defaultBond(),
      date: Worksheets.defaultDate(),
      data: [],
      stat: { mode: "lin", xp: 0, yp: 0 },
      depr: Worksheets.defaultDepr(),
      fmt: { ...Worksheets.DEFAULT_FORMAT },
      ws: null,
      computed: null,
      loose: false,
      tape: keep?.tape ?? [],
      undo: [],
    };
  }

  private static isState(x: unknown): x is CalcState {
    return typeof x === "object" && x !== null && (x as CalcState).v === 1 && Array.isArray((x as CalcState).tape);
  }

  /** Press one key by id (see Keypad). */
  press(id: string): void {
    const s = this.state;
    if (id === "2nd") {
      if (s.second) {
        s.second = false;
        this.untape("2ND");
        s.undo.pop();
      } else {
        const before = this.snapshot();
        s.second = true;
        this.tapeKey("2ND");
        this.keep(before);
      }
      return;
    }
    if (id === "back" && this.undoLast()) return;
    const key = s.second ? Keypad.secondOf(id) : id;
    // A 2ND function is one step: the snapshot taken at 2ND already covers it.
    const shifted = s.second;
    const before = key === "back" ? null : this.snapshot();
    s.second = false;
    if (Keypad.INERT.has(key)) return;
    if (s.error !== null && key !== "ce" && key !== "onoff" && key !== "quit") return;
    const typed = s.armed === null && (/^[0-9]$/.test(key) || key === "dot");
    const entry = s.entry;
    if (!typed) this.record(key);
    const armed = s.armed;
    s.armed = null;
    try {
      this.dispatch(key, armed);
      if (typed) {
        // A digit the display ignored (a second dot, an 11th digit) never happened.
        if (s.entry === entry) return;
        this.recordDigit(key, entry !== null);
      }
      if (SHOWS_VARIABLE.has(key)) {
        s.loose = false;
        // ENTER and CPT leave their own number behind; the others change which value is on screen.
        if (key !== "enter" && key !== "cpt") this.loadVar();
      } else if (key !== "sto" && key !== "rcl" && key !== "inv" && !String(s.armed).startsWith("sto:")) s.loose = true;
    } catch (e) {
      if (!(e instanceof CalcError)) throw e;
      this.fail(e.code);
    }
    if (!Number.isFinite(s.x)) this.fail(1);
    // An answer closes the line: it is history, nothing to take back.
    const last = s.tape.at(-1);
    if (!last || last.result !== undefined) s.undo = [];
    else if (before) this.keep(before, shifted);
  }

  pressAll(keys: string): void {
    for (const k of keys.trim().split(/\s+/)) this.press(k);
  }

  private snapshot() {
    // eslint-disable-next-line @typescript-eslint/no-unused-vars -- undo is left out of its own snapshot
    const { tape, undo, ...state } = this.state;
    const line = tape.at(-1);
    const tokens = line && line.result === undefined ? line.tokens : [];
    return structuredClone({ state, n: tokens.length, last: tokens.at(-1) });
  }

  /** Files what a key changed. A 2ND function joins the step its 2ND opened, so → takes both back. */
  private keep(before: ReturnType<CalculatorMachine["snapshot"]>, shifted = false): void {
    const s = this.state;
    const changed = Object.fromEntries(
      Object.entries(before.state).filter(([key, value]) => JSON.stringify(value) !== JSON.stringify(s[key as keyof CalcState])),
    ) as UndoStep["state"];
    const open = shifted ? s.undo.at(-1) : undefined;
    if (open) open.state = { ...changed, ...open.state };
    else s.undo = [...s.undo, { ...before, state: changed }].slice(-MAX_UNDO);
  }

  /** → : the last keystroke never happened, on the display, in the pending arithmetic and on the tape. */
  private undoLast(): boolean {
    const s = this.state;
    const step = s.undo.pop();
    if (!step) return false;
    Object.assign(s, step.state);
    const line = this.line();
    line.tokens.length = step.n;
    if (step.last) line.tokens[step.n - 1] = step.last;
    if (!step.n) s.tape.pop();
    return true;
  }

  private dispatch(key: string, armed: CalcState["armed"]): void {
    const s = this.state;
    if (/^[0-9]$/.test(key)) return this.digit(key, armed);
    if (armed === "sto" && MEMORY_OPS.has(key)) {
      s.armed = `sto:${BINARY[key]}`;
      return;
    }
    if (key in BINARY) return this.binary(BINARY[key]);
    if ((TVM_KEYS as readonly string[]).includes(key)) return this.tvmKey(key as TvmKey, armed);
    if (key in OPENERS) return this.open(OPENERS[key]);
    switch (key) {
      case "dot":
        if (!(s.entry ?? "").includes(".")) this.type(s.entry === null || s.entry === "-" ? `${s.entry ?? ""}0.` : `${s.entry}.`);
        return;
      case "back":
        if (s.entry !== null) s.entry = s.entry.length > 1 && s.entry !== "-0" ? s.entry.slice(0, -1) : null;
        return;
      case "neg":
        if (s.entry !== null) s.entry = s.entry.startsWith("-") ? s.entry.slice(1) : `-${s.entry}`;
        else Object.assign(s, { x: -s.x, afterOp: false });
        return;
      case "ce":
        return this.clearEntry();
      case "onoff":
        Object.assign(s, { error: null, entry: null, vals: [], ops: [], afterOp: false, ws: null, x: 0, label: null, shown: null, inv: false });
        return;
      case "quit":
        Object.assign(s, { error: null, entry: null, vals: [], ops: [], afterOp: false, ws: null, label: null, shown: null });
        return;
      case "lp":
      case "lb":
        if (s.ops.filter(isOpen).length >= 15) throw new CalcError(3);
        this.take();
        s.ops.push(key === "lp" ? "(" : "[");
        return;
      case "rp":
        return this.close("(");
      case "rb":
        return this.close("[");
      case "eq": {
        this.settle();
        this.result(s.x);
        return;
      }
      case "inv":
        s.inv = !s.inv;
        return;
      case "sto":
      case "rcl":
        s.armed = key;
        return;
      case "cpt":
        if (s.ws) this.computeVar();
        else s.armed = "cpt";
        return;
      case "enter":
        return this.enterVar();
      case "up":
      case "down":
        return this.move(key === "down" ? 1 : -1);
      case "set":
        return this.toggleVar();
      case "del":
      case "ins":
        return this.editFlows(key);
      case "xpy":
        s.x = this.take() * s.py;
        return;
      case "clrtvm":
        s.tvm = { n: 0, iy: 0, pv: 0, pmt: 0, fv: 0 };
        Object.assign(s, { x: 0, entry: null, label: null, shown: null, ws: null });
        return;
      case "clrwork":
        if (s.ws) {
          Worksheets.ALL[s.ws.id].clear(s);
          s.computed = null;
          s.entry = null;
        }
        return;
      case "ans":
        s.x = s.ans;
        s.entry = null;
        s.afterOp = false;
        return;
      case "rand":
        s.x = Math.random();
        s.entry = null;
        s.afterOp = false;
        return;
      default:
        return this.unary(key);
    }
  }

  // ---- number entry and arithmetic ----

  private digit(d: string, armed: CalcState["armed"]): void {
    const s = this.state;
    if (armed === "sto") {
      s.mem[Number(d)] = this.take();
      return;
    }
    if (armed?.startsWith("sto:")) {
      const op = armed.slice(4) as BinaryOp;
      s.mem[Number(d)] = CalculatorMachine.finite(CalculatorMachine.apply(s.mem[Number(d)], op, this.take()));
      return;
    }
    if (armed === "rcl") {
      s.x = s.mem[Number(d)];
      s.entry = null;
      s.afterOp = false;
      return;
    }
    const current = s.entry === null || s.entry === "0" ? "" : s.entry === "-0" ? "-" : s.entry;
    if (current.replace(/[-.]/g, "").length >= MAX_DIGITS) return;
    this.type(current + d);
  }

  private type(entry: string): void {
    const s = this.state;
    s.entry = entry;
    s.afterOp = false;
    s.label = null;
    s.shown = null;
  }

  /** The number on the display, committed: typing stops, the value becomes x. */
  private take(): number {
    const s = this.state;
    if (s.entry !== null) {
      s.x = Number(s.entry === "-" ? 0 : s.entry);
      s.entry = null;
    }
    return s.x;
  }

  private precedence(op: BinaryOp): number {
    if (!this.state.fmt.aos) return 1;
    return op === "add" || op === "sub" ? 1 : op === "mul" || op === "div" ? 2 : 3;
  }

  private binary(op: BinaryOp): void {
    const s = this.state;
    // Two operators in a row: the second replaces the first.
    if (s.afterOp && s.entry === null && s.ops.length && !isOpen(s.ops.at(-1))) {
      s.ops.pop();
      s.x = s.vals.pop() ?? s.x;
    }
    s.vals.push(this.take());
    while (s.ops.length && !isOpen(s.ops.at(-1)) && this.precedence(s.ops.at(-1) as BinaryOp) >= this.precedence(op)) this.reduce();
    if (s.ops.filter((o) => !isOpen(o)).length >= 8) throw new CalcError(3);
    s.ops.push(op);
    s.x = s.vals.at(-1) as number;
    s.afterOp = true;
    s.label = null;
  }

  private reduce(): void {
    const s = this.state;
    const op = s.ops.pop() as BinaryOp;
    const b = s.vals.pop() as number;
    const a = s.vals.pop() as number;
    s.vals.push(CalculatorMachine.finite(CalculatorMachine.apply(a, op, b)));
  }

  /** ")" closes back to its "(", "]" to its "[", finishing any "(" still open inside it. */
  private close(open: "(" | "["): void {
    const s = this.state;
    const at = s.ops.lastIndexOf(open);
    // ")" cannot reach past a "[".
    if (at < 0 || (open === "(" && s.ops.lastIndexOf("[") > at)) return;
    s.vals.push(this.take());
    while (s.ops.length > at + 1) {
      if (s.ops.at(-1) === "(") s.ops.pop();
      else this.reduce();
    }
    s.ops.pop();
    s.x = s.vals.pop() as number;
    s.afterOp = false;
  }

  /** Finish every pending operation, as = does. */
  private settle(): void {
    const s = this.state;
    if (!s.ops.length) {
      this.take();
      return;
    }
    s.vals.push(this.take());
    while (s.ops.length) {
      if (isOpen(s.ops.at(-1))) s.ops.pop();
      else this.reduce();
    }
    s.x = s.vals.pop() as number;
    s.vals = [];
    s.afterOp = false;
  }

  private static apply(a: number, op: BinaryOp, b: number): number {
    switch (op) {
      case "add":
        return a + b;
      case "sub":
        return a - b;
      case "mul":
        return a * b;
      case "div":
        if (b === 0) throw new CalcError(1);
        return a / b;
      case "pow":
        return a ** b;
      case "npr":
        return CalculatorMachine.factorial(a) / CalculatorMachine.factorial(a - b);
      case "ncr":
        return CalculatorMachine.factorial(a) / (CalculatorMachine.factorial(b) * CalculatorMachine.factorial(a - b));
    }
  }

  /** Stops an impossible or overflowing result before it is stored or written to the tape. */
  private static finite(y: number): number {
    if (Number.isNaN(y)) throw new CalcError(2);
    if (!Number.isFinite(y)) throw new CalcError(1);
    return y;
  }

  private static factorial(n: number): number {
    if (!Number.isInteger(n) || n < 0 || n > 69) throw new CalcError(2);
    let f = 1;
    for (let k = 2; k <= n; k++) f *= k;
    return f;
  }

  private unary(key: string): void {
    const s = this.state;
    const x = this.take();
    const inv = s.inv;
    s.inv = false;
    const top = s.ops.at(-1);
    const fns: Record<string, () => number> = {
      sqrt: () => (x < 0 ? Number.NaN : Math.sqrt(x)),
      sq: () => x * x,
      recip: () => (x === 0 ? Number.POSITIVE_INFINITY : 1 / x),
      ln: () => (inv ? Math.exp(x) : x <= 0 ? Number.NaN : Math.log(x)),
      exp: () => Math.exp(x),
      fact: () => CalculatorMachine.factorial(x),
      round: () => Number(this.format(x).replace(/,/g, "")),
      // a + b % adds b percent of a; otherwise % divides by 100.
      pct: () => ((top === "add" || top === "sub") && s.vals.length ? (s.vals.at(-1) as number) * (x / 100) : x / 100),
    };
    const fn = fns[key];
    if (!fn) return;
    const y = fn();
    s.x = CalculatorMachine.finite(y);
    s.afterOp = false;
    s.label = null;
  }

  private clearEntry(): void {
    const s = this.state;
    if (s.error !== null) {
      s.error = null;
      s.x = 0;
      return;
    }
    if (s.entry !== null) {
      s.entry = null;
      if (!s.ws) s.x = 0;
      return;
    }
    if (s.ops.length) {
      Object.assign(s, { vals: [], ops: [], afterOp: false, x: 0 });
      return;
    }
    if (s.ws) s.ws = null;
    Object.assign(s, { x: 0, label: null, shown: null });
  }

  // ---- TVM keys (standard mode) ----

  private tvmKey(key: TvmKey, armed: CalcState["armed"]): void {
    const s = this.state;
    // STO / RCL move the number between the display and the key, leaving the pending arithmetic alone.
    if (armed === "sto" || armed === "rcl") {
      if (armed === "sto") s.tvm[key] = this.take();
      else Object.assign(s, { x: s.tvm[key], entry: null, afterOp: false });
      Object.assign(s, { label: TVM_LABEL[key], shown: "assigned" });
      return;
    }
    s.ws = null;
    if (armed === "cpt") {
      const value = Worksheets.solveTvm(s, key);
      s.tvm[key] = value;
      Object.assign(s, { x: value, label: TVM_LABEL[key], shown: "computed" });
      this.result(value, TVM_LABEL[key]);
      return;
    }
    this.settle();
    s.tvm[key] = s.x;
    Object.assign(s, { label: TVM_LABEL[key], shown: "assigned" });
  }

  // ---- worksheets ----

  private open(id: WorksheetId): void {
    const s = this.state;
    this.settle();
    Object.assign(s, { ws: { id, at: 0 }, entry: null, label: null, shown: null, computed: null });
  }

  private currentVar(): WsVar | null {
    const s = this.state;
    if (!s.ws) return null;
    const vars = Worksheets.ALL[s.ws.id].vars(s);
    return vars[Math.min(s.ws.at, vars.length - 1)];
  }

  /** The number on screen becomes the one +|−, x² and ENTER work on. */
  private loadVar(): void {
    const s = this.state;
    const v = this.currentVar();
    // FORMAT holds settings, not numbers: the answer stays for when you quit.
    if (!s.ws || s.ws.id === "format" || !v || v.kind === "set") return;
    try {
      const raw = Worksheets.ALL[s.ws.id].get(s, v.key);
      s.x = v.kind === "date" ? BondMath.keyDate(raw, s.fmt.eurDate) : raw;
    } catch (e) {
      // No value yet (STAT without data): the display says so itself.
      if (!(e instanceof CalcError)) throw e;
    }
  }

  private enterVar(): void {
    const s = this.state;
    const v = this.currentVar();
    if (!s.ws || !v || v.kind === "auto" || v.kind === "set" || v.kind === "compute") return;
    if (s.ws.id === "reset") {
      Object.assign(s, CalculatorMachine.fresh({ tape: s.tape }), { label: "RST", shown: "assigned" });
      return;
    }
    if (s.entry === null && !s.loose) {
      // Nothing keyed: the value on screen stays (a date is already as keyed).
      if (v.kind === "date") return;
      s.x = Worksheets.ALL[s.ws.id].get(s, v.key);
    }
    this.settle();
    Worksheets.ALL[s.ws.id].set?.(s, v.key, s.x);
    s.computed = null;
  }

  private computeVar(): void {
    const s = this.state;
    const v = this.currentVar();
    const ws = s.ws && Worksheets.ALL[s.ws.id];
    if (!ws?.compute || !v || (v.kind !== "compute" && v.kind !== "both" && !v.cpt && !(s.ws?.id === "amort" && (v.key === "p1" || v.key === "p2")))) return this.loadVar();
    s.entry = null;
    const value = ws.compute(s, v.key);
    s.computed = v.key;
    if (v.kind === "date") {
      // A date leaves its keyed form (MM.DDYY) in the display, as when it was typed.
      s.x = BondMath.keyDate(value, s.fmt.eurDate);
      this.closeLine(`${v.label} = ${this.formatDate(value)}`);
    } else {
      s.x = value;
      this.result(value, v.label);
    }
  }

  private move(step: 1 | -1): void {
    const s = this.state;
    if (!s.ws) return;
    const count = Worksheets.ALL[s.ws.id].vars(s).length;
    s.entry = null;
    s.ws.at = (Math.min(s.ws.at, count - 1) + step + count) % count;
  }

  private toggleVar(): void {
    const s = this.state;
    const v = this.currentVar();
    if (s.ws && v?.kind === "set") Worksheets.ALL[s.ws.id].toggle?.(s, v.key);
  }

  /** DEL / INS a cash flow (CF) or a data pair (DATA). */
  private editFlows(key: "del" | "ins"): void {
    const s = this.state;
    const v = this.currentVar();
    if (!s.ws || !v || v.key === "cf0" || (s.ws.id !== "cf" && s.ws.id !== "data")) return;
    const j = Number(v.key.slice(1)) - 1;
    const cf = s.ws.id === "cf";
    const list: unknown[] = cf ? s.flows : s.data;
    if (key === "del" && j < list.length) list.splice(j, 1);
    if (key === "ins" && list.length < (cf ? CashFlows.MAX_FLOWS : Statistics.MAX_POINTS) && j <= list.length) list.splice(j, 0, cf ? { amount: 0, count: 1 } : { x: 0, y: 1 });
    s.ws.at = cf ? 1 + 2 * j : 2 * j;
  }

  // ---- errors and tape ----

  private fail(code: ErrorCode): void {
    const s = this.state;
    Object.assign(s, { error: code, entry: null, vals: [], ops: [], afterOp: false, armed: null });
    this.closeLine(`Error ${code}`);
  }

  private result(value: number, label?: string): void {
    this.state.ans = value;
    this.closeLine(`${label ? `${label} = ` : ""}${this.format(value)}`);
  }

  private line() {
    const tape = this.state.tape;
    const last = tape.at(-1);
    if (last && last.result === undefined) return last;
    const fresh = { tokens: [] };
    tape.push(fresh);
    if (tape.length > TAPE_LINES) tape.shift();
    return fresh as (typeof tape)[number];
  }

  private closeLine(result: string): void {
    this.line().result = result;
  }

  /** A digit joins the number being typed, or starts a new one. */
  private recordDigit(key: string, typing: boolean): void {
    const tokens = this.line().tokens;
    const last = tokens.at(-1);
    const ch = key === "dot" ? "." : key;
    if (typing && last && !last.key) last.text += ch;
    else tokens.push({ text: ch, key: false });
  }

  private record(key: string): void {
    const tokens = this.line().tokens;
    const last = tokens.at(-1);
    // STO 3 / RCL 3 name a register: the digit is its own number.
    if (/^[0-9]$/.test(key)) {
      tokens.push({ text: key, key: false });
      return;
    }
    if (key === "back") {
      if (last && !last.key) {
        last.text = last.text.slice(0, -1);
        if (!last.text) tokens.pop();
      }
      return;
    }
    this.tapeKey(Keypad.label(key));
  }

  private tapeKey(text: string): void {
    this.line().tokens.push({ text, key: true });
  }

  private untape(text: string): void {
    const tokens = this.line().tokens;
    if (tokens.at(-1)?.text === text) tokens.pop();
  }

  /** The tape as plain text, one calculation per line: "10 [N] 6 [I/Y] … [CPT] [FV] = 1,790.85". */
  tapeText(): string {
    return this.state.tape
      .map((l, i) => `${i + 1}. ${l.tokens.map((t) => (t.key ? `[${t.text}]` : t.text)).join(" ")}${l.result ? (l.result.includes("=") ? ` → ${l.result}` : ` = ${l.result}`) : ""}`)
      .join("\n");
  }

  /** Clears the list, and with it anything it showed as unfinished: nothing hidden joins the next sum. */
  clearTape(): void {
    const s = this.state;
    if (s.entry !== null) {
      Object.assign(s, { entry: null, x: 0 });
      this.loadVar();
    }
    Object.assign(s, { tape: [], undo: [], vals: [], ops: [], afterOp: false, armed: null, second: false, inv: false });
  }

  // ---- display ----

  format(x: number): string {
    const { dec, eurSep } = this.state.fmt;
    const abs = Math.abs(x);
    let text: string;
    if (abs !== 0 && (abs >= 1e10 || (dec === 9 && abs < 1e-9))) {
      const [m, e] = x.toExponential(dec === 9 ? 6 : Math.min(dec, 6)).split("e");
      text = `${m} E${Number(e)}`;
    } else if (dec === 9) {
      text = new Intl.NumberFormat("en-US", { maximumSignificantDigits: 10, maximumFractionDigits: 9 }).format(x);
    } else {
      text = new Intl.NumberFormat("en-US", { minimumFractionDigits: dec, maximumFractionDigits: dec }).format(x);
    }
    if (text === "-0" || /^-0[.,]0*$/.test(text)) text = text.slice(1);
    return eurSep ? CalculatorMachine.swapSeparators(text) : text;
  }

  private formatEntry(entry: string): string {
    const [whole, fraction] = entry.split(".");
    const sign = whole.startsWith("-") ? "-" : "";
    const digits = whole.replace("-", "") || "0";
    const text = `${sign}${Number(digits).toLocaleString("en-US")}${fraction !== undefined ? `.${fraction}` : ""}`;
    return this.state.fmt.eurSep ? CalculatorMachine.swapSeparators(text) : text;
  }

  private formatDate(ms: number): string {
    const d = new Date(ms);
    const mm = String(d.getUTCMonth() + 1).padStart(2, "0");
    const dd = String(d.getUTCDate()).padStart(2, "0");
    return this.state.fmt.eurDate ? `${dd}-${mm}-${d.getUTCFullYear()}` : `${mm}-${dd}-${d.getUTCFullYear()}`;
  }

  private static swapSeparators(text: string): string {
    return text.replace(/[.,]/g, (c) => (c === "." ? "," : "."));
  }

  /** Outside a worksheet: N I/Y PV PMT FV. Inside one: each of its values (CF0, C01, F01, …), the one on screen marked. */
  private registers(): CalcView["registers"] {
    const s = this.state;
    if (!s.ws) return TVM_KEYS.map((key) => ({ key, label: TVM_LABEL[key], value: this.format(s.tvm[key]), current: s.label === TVM_LABEL[key] }));
    const ws = Worksheets.ALL[s.ws.id];
    const at = this.currentVar()?.key;
    return ws.vars(s).map((v) => {
      let value = "";
      if (v.kind !== "set") {
        try {
          const raw = ws.get(s, v.key);
          value = v.kind === "date" ? this.formatDate(raw) : this.format(raw);
        } catch {
          value = "–";
        }
      }
      return { key: v.key, label: v.label, value, current: v.key === at };
    });
  }

  view(): CalcView {
    const s = this.state;
    const flags = { second: s.second, inv: s.inv, bgn: s.bgn, compute: s.armed === "cpt", enter: false, set: false, up: false, down: false, del: false, ins: false, rad: s.fmt.rad };
    const registers = this.registers();
    const base = { flags, registers, py: s.py, cy: s.cy, aos: s.fmt.aos };
    if (s.error !== null) return { ...base, label: "", value: `Error ${s.error}`, equals: false, computed: false, error: { code: s.error, reason: CalcError.MESSAGES[s.error] } };

    const v = this.currentVar();
    if (s.ws && v) {
      const ws = Worksheets.ALL[s.ws.id];
      const count = ws.vars(s).length;
      Object.assign(flags, {
        enter: v.kind === "enter" || v.kind === "both" || v.kind === "date",
        compute: v.kind === "compute" || v.kind === "both" || !!v.cpt,
        set: v.kind === "set",
        up: count > 1,
        down: count > 1,
        del: (s.ws.id === "cf" && v.key !== "cf0") || s.ws.id === "data",
        ins: (s.ws.id === "cf" && v.key !== "cf0") || s.ws.id === "data",
      });
      if (v.kind === "set") return { ...base, label: v.label, value: "", equals: false, computed: false, error: null };
      if (s.entry !== null) return { ...base, label: v.label, value: this.formatEntry(s.entry), equals: false, computed: false, error: null };
      if (s.loose) return { ...base, label: v.label, value: this.format(s.x), equals: false, computed: false, error: null };
      try {
        const raw = ws.get(s, v.key);
        const value = v.kind === "date" ? this.formatDate(raw) : this.format(raw);
        return { ...base, label: v.label, value, equals: true, computed: s.computed === v.key || v.kind === "auto", error: null };
      } catch (e) {
        if (!(e instanceof CalcError)) throw e;
        return { ...base, label: v.label, value: `Error ${e.code}`, equals: false, computed: false, error: { code: e.code, reason: e.reason } };
      }
    }
    if (s.entry !== null) return { ...base, label: "", value: this.formatEntry(s.entry), equals: false, computed: false, error: null };
    return { ...base, label: s.label ?? "", value: this.format(s.x), equals: s.label !== null, computed: s.shown === "computed", error: null };
  }
}
