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
  date: s.date,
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
  const lec = (id: string, date: string, amountMinor: number): Source => ({
    kind: "lecture",
    id,
    clientId: "c1",
    currency: "AED",
    date,
    amountMinor,
    memo: "Lecture",
  });
  const pay2 = (id: string, date: string, amountMinor: number, method?: "cash"): Source => ({
    kind: "payment",
    id,
    clientId: "c1",
    currency: "AED",
    date,
    amountMinor,
    memo: "Payment",
    method,
  });
  const net = (entries: ReturnType<typeof JournalRules.plan>, account: string) =>
    entries
      .flatMap((e) => e.lines)
      .filter((l) => l.account === account)
      .reduce((n, l) => n + l.debitMinor - l.creditMinor, 0);
  it("a payment clears what is owed and keeps the rest as the student's credit", () => {
    const entries = JournalRules.plan([lec("a", "2026-12-01", 50000), pay2("p", "2026-12-05", 80000)], [], "2026-12-10");
    expect(JournalRules.balanced(entries)).toBe(true);
    expect(net(entries, "12000")).toBe(0); // owed 500, paid 800: receivable cleared
    expect(net(entries, "21000")).toBe(-30000); // 300 kept as credit (a liability)
    expect(net(entries, "11001")).toBe(80000);
  });
  it("cash goes to Cash in hand, not the bank", () => {
    const entries = JournalRules.plan([lec("a", "2026-12-01", 10000), pay2("p", "2026-12-02", 10000, "cash")], [], "2026-12-10");
    expect(net(entries, "11002")).toBe(10000);
    expect(net(entries, "11001")).toBe(0);
  });
  it("credit is used up by the next lecture, in the same entry", () => {
    const entries = JournalRules.plan([pay2("p", "2026-12-01", 20000), lec("a", "2026-12-03", 15000)], [], "2026-12-10");
    expect(JournalRules.balanced(entries)).toBe(true);
    expect(net(entries, "21000")).toBe(-5000); // 200 in, 150 used: 50 left
    expect(net(entries, "12000")).toBe(0);
    expect(net(entries, "41000")).toBe(-15000);
  });
  it("an earlier lecture added later changes what a payment clears: that payment is reversed and posted again", () => {
    const before = JournalRules.plan([pay2("p", "2026-12-05", 10000)], [], "2026-12-06"); // no lecture yet: all of it is credit
    const posted: Posted[] = before.map((e) => ({ ...e }));
    const after = JournalRules.plan([lec("a", "2026-12-01", 10000), pay2("p", "2026-12-05", 10000)], posted, "2026-12-07");
    expect(after.filter((e) => e.source === "payment").map((e) => [e.kind, e.revision])).toEqual([
      ["reversal", 1],
      ["post", 2],
    ]);
    expect(after.some((e) => e.source === "lecture" && e.kind === "post")).toBe(true);
    // replacing an entry reverses it on its own day, so the month nets out; undoing it for good is dated the day it is noticed
    expect(after.find((e) => e.source === "payment" && e.kind === "reversal")?.date).toBe("2026-12-05");
    expect(JournalRules.plan([], [{ ...posted[0], date: "2026-12-06" }], "2026-12-09")[0].date).toBe("2026-12-09");
  });
  it("skips zero-value sources", () => {
    expect(JournalRules.plan([{ ...inv, amountMinor: 0 }], [], "2026-12-10")).toEqual([]);
  });
});
