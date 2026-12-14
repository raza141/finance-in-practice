/** One key face: what the key does, the label printed on it. */
export interface KeyFace {
  id: string;
  label: string;
}

export interface KeyDef extends KeyFace {
  /** The 2ND function printed above the key. */
  second?: KeyFace;
  /** Physical keyboard shortcut shown in the key's tooltip. */
  kbd?: string;
}

const k = (id: string, label: string, second?: [string, string], extra: Partial<KeyDef> = {}): KeyDef => ({
  id,
  label,
  ...(second ? { second: { id: second[0], label: second[1] } } : {}),
  ...extra,
});

/** BA II Plus key layout, 9 rows × 5; the = key also fills row 9 column 5. */
export class Keypad {
  static readonly ROWS: readonly (readonly (KeyDef | null)[])[] = [
    [k("cpt", "CPT", ["quit", "QUIT"], { kbd: "C" }), k("enter", "ENTER", ["set", "SET"]), k("up", "↑", ["del", "DEL"], { kbd: "↑" }), k("down", "↓", ["ins", "INS"], { kbd: "↓" }), k("onoff", "ON|OFF")],
    [k("2nd", "2ND", undefined, { kbd: "S" }), k("cf", "CF"), k("npv", "NPV"), k("irr", "IRR"), k("back", "→", undefined, { kbd: "Backspace" })],
    [k("n", "N", ["xpy", "xP/Y"], { kbd: "N" }), k("iy", "I/Y", ["py", "P/Y"], { kbd: "I" }), k("pv", "PV", ["amort", "AMORT"], { kbd: "P" }), k("pmt", "PMT", ["bgn", "BGN"], { kbd: "M" }), k("fv", "FV", ["clrtvm", "CLR TVM"], { kbd: "F" })],
    [k("pct", "%", ["k", "K"], { kbd: "%" }), k("sqrt", "√x"), k("sq", "x²"), k("recip", "1/x"), k("div", "÷", ["rand", "RAND"], { kbd: "/" })],
    [k("inv", "INV", ["hyp", "HYP"]), k("lp", "(", ["lb", "["], { kbd: "(" }), k("rp", ")", ["rb", "]"], { kbd: ")" }), k("pow", "yˣ", ["tan", "TAN"], { kbd: "^" }), k("mul", "×", ["fact", "x!"], { kbd: "*" })],
    [k("ln", "LN", ["exp", "eˣ"]), k("7", "7", ["data", "DATA"]), k("8", "8", ["stat", "STAT"]), k("9", "9", ["bond", "BOND"]), k("sub", "−", ["npr", "nPr"], { kbd: "-" })],
    [k("sto", "STO", ["round", "ROUND"]), k("4", "4", ["depr", "DEPR"]), k("5", "5", ["dpct", "Δ%"]), k("6", "6", ["brkevn", "BRKEVN"]), k("add", "+", ["ncr", "nCr"], { kbd: "+" })],
    [k("rcl", "RCL"), k("1", "1", ["date", "DATE"]), k("2", "2", ["iconv", "ICONV"]), k("3", "3", ["profit", "PROFIT"]), k("eq", "=", ["ans", "ANS"], { kbd: "=" })],
    [k("ce", "CE|C", ["clrwork", "CLR WORK"], { kbd: "Esc" }), k("0", "0", ["mem", "MEM"]), k("dot", ".", ["format", "FORMAT"]), k("neg", "+|−", ["reset", "RESET"]), null],
  ];

  /**
   * Worked examples for the empty tape. Each starts from any leftover state: ON|OFF clears an error, a pending 2ND
   * and an open worksheet; CLR TVM zeroes PMT, so BGN/END does not matter; P/Y is set to 1.
   */
  static readonly EXAMPLES = [
    { label: "TVM future value", keys: "onoff 2nd fv 2nd iy 1 enter 2nd cpt 1 0 n 6 iy 1 0 0 0 neg pv cpt fv" },
    { label: "Cash flows NPV and IRR", keys: "onoff cf 2nd ce 7 0 0 0 neg enter down 3 0 0 0 enter down down 4 0 0 0 enter down down 5 0 0 0 enter down 4 enter npv 2 0 enter down cpt irr cpt" },
  ] as const;

  /** 2ND functions this calculator does not offer yet: the label stays for muscle memory, the key does nothing. */
  static readonly INERT = new Set(["k", "hyp", "tan", "dpct", "brkevn", "profit", "mem"]);

  private static readonly byId = new Map(
    Keypad.ROWS.flat()
      .filter((key): key is KeyDef => key !== null)
      .flatMap((key) => [[key.id, key] as const, ...(key.second ? [[key.second.id, key.second] as const] : [])]),
  );

  static label(id: string): string {
    return Keypad.byId.get(id)?.label ?? id;
  }

  /** The 2ND function of a key, or the key itself when it has none. */
  static secondOf(id: string): string {
    const key = Keypad.byId.get(id) as KeyDef | undefined;
    return key?.second?.id ?? id;
  }

  /**
   * Physical keyboard → key id. `inWorksheet` decides what Enter means: ENTER inside a worksheet, = outside.
   * Letters are case-insensitive; returns null for keys the calculator ignores.
   */
  static fromKeyboard(key: string, inWorksheet: boolean): string | null {
    if (/^[0-9]$/.test(key)) return key;
    const map: Record<string, string> = {
      ".": "dot",
      ",": "dot",
      "+": "add",
      "-": "sub",
      "*": "mul",
      x: "mul",
      "/": "div",
      "^": "pow",
      "(": "lp",
      ")": "rp",
      "[": "lb",
      "]": "rb",
      "%": "pct",
      "=": "eq",
      Enter: inWorksheet ? "enter" : "eq",
      Backspace: "back",
      Escape: "ce",
      ArrowUp: "up",
      ArrowDown: "down",
      n: "n",
      i: "iy",
      p: "pv",
      m: "pmt",
      f: "fv",
      c: "cpt",
      s: "2nd",
    };
    return map[key.length === 1 ? key.toLowerCase() : key] ?? null;
  }
}
