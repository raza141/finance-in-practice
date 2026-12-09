import { describe, expect, it } from "vitest";

import { JournalRules } from "./JournalRules";
import type { Posted, Source } from "../types";

const inv: Source = { kind: "invoice", id: "i1", clientId: "c1", currency: "AED", date: "2026-12-01", amountMinor: 30000, memo: "Invoice 1" };
const pay: Source = { kind: "payment", id: "p1", clientId: "c1", currency: "AED", date: "2026-12-05", amountMinor: 10000, memo: "Payment 1" };
const asPosted = (s: Source, kind: Posted["kind"] = "post"): Posted => ({
  source: s.kind,
  sourceId: s.id,
  kind,
  revision: 1,
  clientId: s.clientId,
  currency: s.currency,
  memo: s.memo,
  lines: JournalRules.lines(s.kind, s.amountMinor),
});

describe("JournalRules", () => {
  it("posts an invoice to receivable and revenue, a payment to bank and receivable, a credit note back", () => {
    expect(JournalRules.lines("invoice", 100)).toEqual([
      { account: "12000", debitMinor: 100, creditMinor: 0 },
      { account: "41000", debitMinor: 0, creditMinor: 100 },
    ]);
    expect(JournalRules.lines("payment", 100)[0].account).toBe("11001");
    expect(JournalRules.lines("credit_note", 100)[0].account).toBe("41000");
  });
  it("posts each source once and every entry balances", () => {
    const first = JournalRules.plan([inv, pay], [], "2026-12-10");
    expect(first).toHaveLength(2);
    expect(JournalRules.balanced(first)).toBe(true);
    const posted: Posted[] = first.map((e) => ({ ...e, kind: e.kind, revision: e.revision }));
    expect(JournalRules.plan([inv, pay], posted, "2026-12-11")).toEqual([]);
  });
  it("reverses a posting once when its source is gone, dated the day it is noticed, never editing the old one", () => {
    const gone = JournalRules.plan([], [asPosted(inv)], "2026-12-10");
    expect(gone).toHaveLength(1);
    expect(gone[0]).toMatchObject({ kind: "reversal", date: "2026-12-10" });
    expect(gone[0].lines).toEqual([
      { account: "12000", debitMinor: 0, creditMinor: 30000 },
      { account: "41000", debitMinor: 30000, creditMinor: 0 },
    ]);
    expect(JournalRules.plan([], [asPosted(inv), asPosted(inv, "reversal")], "2026-12-11")).toEqual([]);
  });
  it("books a lecture when taught, a billed cancellation to its own account", () => {
    const lec: Source = { kind: "lecture", id: "l1", clientId: "c1", currency: "AED", date: "2026-12-05", amountMinor: 15000, memo: "Lecture" };
    const [e, f] = JournalRules.plan([lec, { ...lec, id: "l2", revenueAccount: "41900" }], [], "2026-12-10");
    expect(e.lines).toEqual([
      { account: "12000", debitMinor: 15000, creditMinor: 0 },
      { account: "41000", debitMinor: 0, creditMinor: 15000 },
    ]);
    expect(f.lines[1].account).toBe("41900");
    expect(e.date).toBe("2026-12-05");
  });
  it("an amount that changed is reversed and posted again as the next revision, once", () => {
    const lec: Source = { kind: "lecture", id: "l1", clientId: "c1", currency: "AED", date: "2026-12-05", amountMinor: 15000, memo: "Lecture" };
    const first = asPosted(lec);
    const fixed = { ...lec, amountMinor: 12500 };
    const next = JournalRules.plan([fixed], [first], "2026-12-10");
    expect(next.map((e) => [e.kind, e.revision, e.lines[0].debitMinor + e.lines[0].creditMinor])).toEqual([
      ["reversal", 1, 15000],
      ["post", 2, 12500],
    ]);
    const done = [first, asPosted(lec, "reversal"), { ...asPosted(fixed), revision: 2 }];
    expect(JournalRules.plan([fixed], done, "2026-12-11")).toEqual([]);
    // and later the lecture goes away: only revision 2 is reversed
    expect(JournalRules.plan([], done, "2026-12-12").map((e) => [e.kind, e.revision])).toEqual([["reversal", 2]]);
  });
  it("an invoice whose lines were all lectures posts nothing, and an old full posting of it is reversed", () => {
    expect(JournalRules.plan([{ ...inv, amountMinor: 0 }], [], "2026-12-10")).toEqual([]);
    expect(JournalRules.plan([{ ...inv, amountMinor: 0 }], [asPosted(inv)], "2026-12-10").map((e) => e.kind)).toEqual(["reversal"]);
  });
  it("skips zero-value sources", () => {
    expect(JournalRules.plan([{ ...inv, amountMinor: 0 }], [], "2026-12-10")).toEqual([]);
  });
});
