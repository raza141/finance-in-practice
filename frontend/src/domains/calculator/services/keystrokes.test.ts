import { describe, expect, it } from "vitest";

import { CalculatorMachine } from "./CalculatorMachine";
import { Keypad } from "./Keypad";

// Classic problems keyed exactly as on a BA II Plus; answers from the TI guidebook or reference-cases.test.ts.
const run = (keys: string, setup?: (m: CalculatorMachine) => void) => {
  const m = new CalculatorMachine();
  setup?.(m);
  m.pressAll(keys);
  return m;
};
const dec2 = (m: CalculatorMachine) => m.pressAll("2nd dot 2 enter 2nd cpt");

describe("keystrokes", () => {
  it("a long cash-flow entry stays small to save, and → still walks all the way back", () => {
    const m = run("cf");
    for (let i = 0; i < 20; i++) m.pressAll("down 1 2 3 4 5 enter down 2 enter");
    expect(JSON.stringify(m.state).length).toBeLessThan(40_000);
    for (let i = 0; i < 200; i++) m.press("back");
    expect(m.state.undo).toEqual([]);
    expect(run("1 0 2nd fv back").state.tvm).toEqual(run("1 0").state.tvm);
    expect(run("5 0 pv 2nd fv back").state.tvm.pv).toBe(50);
  });

  it("leaving FORMAT keeps the answer on screen; CPT on an entry field leaves its value to work on", () => {
    expect(run("8 eq 2nd dot 2nd cpt").view().value).toBe("8.0000");
    expect(run("cf 1 0 0 mul 2 eq cpt neg").view().value).toBe("0.0000");
  });

  it("STO + − × ÷ yˣ n works on the memory and leaves the display and pending arithmetic alone", () => {
    const m = run("1 0 sto 1 5 sto add 1");
    expect([m.state.mem[1], m.view().value]).toEqual([15, "5.0000"]);
    expect(m.tapeText()).toBe("1. 10 [STO] 1 5 [STO] [+] 1");
    m.pressAll("3 sto sub 1 2 sto mul 1 4 sto div 1 2 sto pow 1");
    expect(m.state.mem[1]).toBe(36);
    expect(run("8 sto 1 2 mul 3 sto add 1 eq").view().value).toBe("6.0000");
    expect(run("0 sto div 1").view().value).toBe("Error 1");
    expect(run("cf 5 sto add 1").view().label).toBe("CF0");
  });

  it("in a worksheet, +|− and x² work on the value on screen, not a leftover number", () => {
    expect(run("cf 7 0 0 0 enter down 3 0 0 0 enter up neg enter").state.cf0).toBe(-7000);
    expect(run("cf 5 enter down 9 enter up sq").view().value).toBe("25.0000");
  });

  it("overflow is Error 1, and nothing infinite is stored or written to the tape", () => {
    const m = run("9 pow 7 2 0 eq");
    expect(m.view().value).toBe("Error 1");
    expect(m.tapeText()).not.toMatch(/Infinity|NaN/);
    expect(run("9 pow 7 2 0 pv").state.tvm.pv).toBe(0);
    expect(run("8 neg pow 0 dot 5 eq").view().value).toBe("Error 2");
  });

  it("RCL recalls a TVM value without overwriting it; STO stores one mid-calculation", () => {
    const m = run("1 0 0 pv 7 rcl pv");
    expect([m.state.tvm.pv, m.view().value]).toEqual([100, "100.0000"]);
    expect(run("4 pv 2 mul rcl pv add 1 eq").view().value).toBe("9.0000");
    const s = run("2 mul 5 sto n add 1 eq");
    expect([s.state.tvm.n, s.view().value]).toEqual([5, "11.0000"]);
  });

  it("( ends the number before it", () => {
    expect(run("2 lp 3 rp eq").view().value).toBe("3.0000");
  });

  it("inside a worksheet, arithmetic and recalls show on the display, and ENTER stores what is shown", () => {
    expect(run("cf 1 0 0 mul 2 eq").view().value).toBe("200.0000");
    expect(run("5 sto 1 cf rcl 1").view().value).toBe("5.0000");
    expect(run("cf 1 0 0 mul 2 eq enter down").view().label).toBe("C01");
    // ENTER without keying anything keeps the value on screen, not a number left over from before.
    expect(run("cf 1 0 0 enter down enter").state.flows).toEqual([{ amount: 0, count: 1 }]);
  });

  it("the tape shows only digits the display took", () => {
    expect(run("5 sto 1 5").tapeText()).toBe("1. 5 [STO] 1 5");
    expect(run("1 dot dot 5").tapeText()).toBe("1. 1.5");
    expect(run("1 2 3 4 5 6 7 8 9 0 1").tapeText()).toBe("1. 1234567890");
  });

  it("ANS and RCL after an operator are its second number, so the next operator keeps it", () => {
    expect(run("8 eq 2 mul 2nd eq add 1 eq").view().value).toBe("17.0000");
    expect(run("8 sto 1 2 mul rcl 1 add 1 eq").view().value).toBe("17.0000");
    expect(run("6 dot 7 8 8 6 eq div 0 dot 6 2 8 eq").view().value).toBe("10.8099");
  });

  it("→ takes back a mistaken operator, on the display and the tape", () => {
    const m = run("5 sub back mul 3 eq");
    expect(m.view().value).toBe("15.0000");
    expect(m.tapeText()).toContain("5 [×] 3 [=]");
    expect(run("2 add 3 mul 4 sub back mul 5 eq", (c) => (c.state.fmt.aos = true)).view().value).toBe("62.0000");
  });

  it("→ takes back a sign, a 2ND function and digits, down to an empty tape", () => {
    expect(run("5 neg back").tapeText()).toBe("1. 5");
    expect(run("5 2nd lp back").tapeText()).toBe("1. 5");
    const m = run("5 mul back back");
    expect(m.view().value).toBe("0.0000");
    expect(m.state.tape).toEqual([]);
  });

  it("[ ] around ( ): the inner bracket solves first", () => {
    expect(run("2 mul 2nd lp 3 add lp 4 add 1 rp mul 2 2nd rp eq", (c) => (c.state.fmt.aos = true)).view().value).toBe("26.0000");
    // ")" does not close a "["; "]" closes a "(" left open inside it.
    expect(run("2 mul 2nd lp 3 add 1 rp add 1 2nd rp eq").view().value).toBe("10.0000");
    expect(run("2 mul 2nd lp 1 add lp 3 add 1 2nd rp eq").view().value).toBe("10.0000");
  });

  it("TVM: 10 N 6 I/Y 1000 +|− PV CPT FV", () => {
    const m = run("1 0 n 6 iy 1 0 0 0 neg pv cpt fv", dec2);
    expect(m.view()).toMatchObject({ label: "FV", value: "1,790.85", equals: true, computed: true });
    expect(m.tapeText()).toContain("10 [N] 6 [I/Y] 1000 [+|−] [PV] [CPT] [FV] → FV = 1,790.85");
  });

  it("BGN mode annuity PV, with BGN on the display", () => {
    const m = run("2nd pmt 2nd enter 2nd cpt 1 0 n 1 0 iy 2 0 0 0 0 neg pmt cpt pv", dec2);
    expect(m.view().flags.bgn).toBe(true);
    expect(m.view().value).toBe("135,180.48");
  });

  it("P/Y = 12 sets C/Y too; xP/Y gives N", () => {
    const m = run("2nd iy 1 2 enter 2nd cpt 3 0 2nd n n 5 dot 5 iy 7 5 0 0 0 pv 0 fv cpt pmt", dec2);
    expect(m.state.cy).toBe(12);
    expect(m.state.tvm.n).toBe(360);
    expect(m.view().value).toBe("-425.84");
  });

  it("2ND CLR TVM zeroes the registers, CE|C does not", () => {
    const m = run("1 0 0 pv ce ce");
    expect(m.state.tvm.pv).toBe(100);
    m.pressAll("2nd fv");
    expect(m.state.tvm.pv).toBe(0);
  });

  it("Error 5 shows the code and the reason, CE|C clears it", () => {
    const m = run("1 0 n 1 0 0 neg pv 2 0 0 neg fv 0 pmt cpt iy");
    expect(m.view().value).toBe("Error 5");
    expect(m.view().error?.reason).toMatch(/negative/);
    m.press("5");
    expect(m.view().value).toBe("Error 5");
    m.press("ce");
    expect(m.view().error).toBeNull();
  });

  it("CF worksheet: uneven flows, NPV and IRR", () => {
    const m = run("cf 2nd ce 7 0 0 0 neg enter down 3 0 0 0 enter down down 4 0 0 0 enter down down 5 0 0 0 enter down 4 enter", dec2);
    m.pressAll("npv 2 0 enter down cpt");
    expect(m.view()).toMatchObject({ label: "NPV", value: "7,266.44", computed: true });
    m.pressAll("irr cpt");
    expect(m.view().value).toBe("52.71");
  });

  it("the tape's examples give the same answers from a dirty state (Error, 2ND pending, worksheet open, P/Y 12, BGN)", () => {
    const dirty = () => run("2nd pmt 2nd enter 2nd cpt 2nd iy 1 2 enter 2nd cpt 5 pmt 2nd dot 2 enter 1 0 n 1 0 0 neg pv 2 0 0 neg fv 0 pmt cpt iy 2nd", (c) => dec2(c));
    expect(dirty().view().value).toBe("Error 5");
    expect(dirty().state).toMatchObject({ second: true, py: 12, bgn: true });
    const [tvm, cf] = Keypad.EXAMPLES;
    const a = dirty();
    a.pressAll(tvm.keys);
    expect(a.view()).toMatchObject({ label: "FV", value: "1,790.85" });
    const b = dirty();
    b.pressAll(cf.keys);
    expect(b.view().value).toBe("52.71");
    b.pressAll("npv down");
    expect(b.view().value).toBe("7,266.44");
  });

  it("AMORT after a mortgage payment, at DEC 2", () => {
    const m = run("2nd iy 1 2 enter 2nd cpt 3 6 0 n 6 dot 1 2 5 iy 1 2 0 0 0 0 pv 0 fv cpt pmt", dec2);
    m.pressAll("2nd pv 1 enter down 9 enter down");
    expect(m.view()).toMatchObject({ label: "BAL", value: "118,928.63" });
    m.pressAll("down");
    expect(m.view().value).toBe("-1,071.37");
    m.pressAll("down");
    expect(m.view().value).toBe("-5,490.80");
  });

  it("ICONV: nominal 12% monthly to effective", () => {
    const m = run("2nd 2 1 2 enter down down 1 2 enter up cpt", dec2);
    expect(m.view()).toMatchObject({ label: "EFF", value: "12.68" });
  });

  it("BOND: semiannual 30/360 price and accrued interest", () => {
    const m = run("2nd 9 6 dot 1 2 0 4 enter down 7 enter down 1 2 dot 3 1 0 5 enter down down 2nd enter down down 8 enter down cpt", (c) => c.pressAll("2nd dot 4 enter 2nd cpt"));
    expect(m.view()).toMatchObject({ label: "PRI", value: "98.5627" });
    m.press("down");
    expect(m.view()).toMatchObject({ label: "AI", value: "3.1500" });
  });

  it("Chn vs AOS: 3 + 2 × 4 =", () => {
    expect(run("3 add 2 mul 4 eq").view().value).toBe("20.0000");
    expect(run("2nd dot down down down down 2nd enter 2nd cpt 3 add 2 mul 4 eq").view().value).toBe("11.0000");
  });

  it("brackets, STO/RCL, √ and yˣ", () => {
    expect(run("lp 2 add 3 rp mul 4 eq").view().value).toBe("20.0000");
    expect(run("1 dot 0 5 pow 1 0 eq sto 3 ce rcl 3").view().value).toBe("1.6289");
    expect(run("1 6 sqrt").view().value).toBe("4.0000");
  });

  it("clearing the list drops the unfinished sum, so nothing hidden joins the next one", () => {
    const sum = "1 6 3 dot 8 div lp 1 6 3 dot 8 sub 3 6 dot 2 rp eq";
    for (const left of ["1 0 0 0 sub", "6 mul lp 2 add", "9 9"]) {
      const m = run(`5 sto 1 5 0 pv ${left}`);
      m.clearTape();
      m.pressAll(sum);
      expect(m.view().value).toBe("1.2837");
      expect([m.state.mem[1], m.state.tvm.pv]).toEqual([5, 50]);
    }
  });

  it("state survives a save and reload", () => {
    const m = run("1 2 3 pv");
    const again = new CalculatorMachine(JSON.parse(JSON.stringify(m.state)));
    expect(again.state.tvm.pv).toBe(123);
    expect(new CalculatorMachine({ junk: true }).state.tvm.pv).toBe(0);
  });
});
