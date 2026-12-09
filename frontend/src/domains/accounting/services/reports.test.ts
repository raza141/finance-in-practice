import { describe, expect, it } from "vitest";

import type { Source } from "../types";
import { Ageing } from "./Ageing";
import { JournalRules } from "./JournalRules";
import { Reports, type AccountBalance } from "./Reports";

const lec = (id: string, date: string, amountMinor: number): Source => ({ kind: "lecture", id, clientId: "c1", currency: "AED", date, amountMinor, memo: "L" });
const pay = (id: string, date: string, amountMinor: number): Source => ({ kind: "payment", id, clientId: "c1", currency: "AED", date, amountMinor, memo: "P" });

describe("Ageing", () => {
  it("pays the oldest charges first and ages what is left from the charge day", () => {
    const [a] = Ageing.of(
      [lec("a", "2026-10-01", 10000), lec("b", "2026-11-20", 10000), lec("c", "2026-12-08", 10000), pay("p", "2026-11-25", 15000)],
      "2026-12-10",
    );
    expect(a.owedMinor).toBe(15000);
    expect(a.buckets).toEqual([10000, 5000, 0, 0]); // c (2 days) and half of b (20 days)
    expect(a.oldest).toBe("2026-11-20");
  });
  it("lists nothing for a student who paid ahead, and buckets over 60 days", () => {
    expect(Ageing.of([lec("a", "2026-12-01", 5000), pay("p", "2026-12-02", 9000)], "2026-12-10")).toEqual([]);
    expect(Ageing.of([lec("a", "2026-09-01", 5000)], "2026-12-10")[0].buckets).toEqual([0, 0, 0, 5000]);
  });
});

describe("Reports", () => {
  // Books from real rules: a lecture, a payment of more than owed, an expense paid personally, a drawing.
  const sources: Source[] = [
    lec("a", "2026-12-01", 15000),
    pay("p", "2026-12-02", 20000),
    { kind: "expense", id: "e1", clientId: null, currency: "AED", date: "2026-12-03", amountMinor: 3000, memo: "Petrol", account: "56000", funding: "owner" },
    { kind: "expense", id: "e2", clientId: null, currency: "AED", date: "2026-12-04", amountMinor: 5000, memo: "Drawing", account: "32000", funding: "bank" },
  ];
  const entries = JournalRules.plan(sources, [], "2026-12-10");
  const kinds: Record<string, AccountBalance["kind"]> = {
    "11001": "asset",
    "12000": "asset",
    "21000": "liability",
    "31000": "equity",
    "32000": "equity",
    "41000": "revenue",
    "56000": "expense",
  };
  const totals = new Map<string, AccountBalance>();
  for (const l of entries.flatMap((e) => e.lines)) {
    const t = totals.get(l.account) ?? { currency: "AED" as const, code: l.account, name: l.account, kind: kinds[l.account], debitMinor: 0, creditMinor: 0 };
    t.debitMinor += l.debitMinor;
    t.creditMinor += l.creditMinor;
    totals.set(l.account, t);
  }
  const rows = [...totals.values()];
  it("the entries balance and the income statement is revenue less expenses", () => {
    expect(JournalRules.balanced(entries)).toBe(true);
    expect(Reports.income(rows)).toMatchObject({ revenueMinor: 15000, expensesMinor: 3000, profitMinor: 12000 });
  });
  it("the balance sheet balances to the fils, drawings reducing equity", () => {
    const b = Reports.balanceSheet(rows);
    expect(b.balanced).toBe(true);
    expect(b.assetsMinor).toBe(20000 - 5000); // bank in 200, drawing out 50; nothing owed
    expect(b.liabilitiesMinor).toBe(5000); // 50 left as the student's credit
  });
});
