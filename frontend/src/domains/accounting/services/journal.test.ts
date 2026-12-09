import { describe, expect, it } from "vitest";

import { JournalRules } from "./JournalRules";
import type { Posted, Source } from "../types";

const inv: Source = { kind: "invoice", id: "i1", clientId: "c1", currency: "AED", date: "2026-12-01", amountMinor: 30000, memo: "Invoice 1" };
const pay: Source = { kind: "payment", id: "p1", clientId: "c1", currency: "AED", date: "2026-12-05", amountMinor: 10000, memo: "Payment 1" };
const asPosted = (s: Source, kind: Posted["kind"] = "post"): Posted => ({
  source: s.kind,
  sourceId: s.id,
  kind,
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
    expect(
      JournalRules.plan(
        [inv, pay],
        first.map((e) => asPosted({ ...inv, kind: e.source, id: e.sourceId }, e.kind)),
        "2026-12-11",
      ),
    ).toEqual([]);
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
  it("skips zero-value sources", () => {
    expect(JournalRules.plan([{ ...inv, amountMinor: 0 }], [], "2026-12-10")).toEqual([]);
  });
});
