import { describe, expect, it } from "vitest";

import type { LedgerEntry } from "../types";
import { Ledger } from "./Ledger";

const e = (date: string, kind: LedgerEntry["kind"], debitMinor: number, creditMinor: number): LedgerEntry => ({
  date,
  kind,
  documentId: date + kind,
  number: null,
  currency: "AED",
  debitMinor,
  creditMinor,
});

describe("Ledger.range", () => {
  const entries = [
    e("2026-12-01", "lecture", 15000, 0),
    e("2026-12-03", "lecture", 15000, 0),
    e("2026-12-05", "payment", 0, 20000),
    e("2026-12-09", "lecture", 15000, 0),
  ];
  it("brings the balance forward and ends on the last day asked for", () => {
    const [s] = Ledger.range(entries, "2026-12-04", "2026-12-31");
    expect(s.openingMinor).toBe(30000);
    expect(s.rows.map((r) => r.date)).toEqual(["2026-12-05", "2026-12-09"]);
    expect(s.closingMinor).toBe(25000);
  });
  it("with no ends it is the whole account", () => {
    const [s] = Ledger.range(entries, null, null);
    expect(s.openingMinor).toBe(0);
    expect(s.rows).toHaveLength(4);
    expect(s.closingMinor).toBe(25000);
  });
  it("a month is the same thing", () => {
    expect(Ledger.statement(entries, "2026-12")[0].closingMinor).toBe(25000);
  });
});
