import { describe, expect, it } from "vitest";

import { Allowances, type Pot } from "./Allowances";
import { JournalRules } from "./JournalRules";

const pkg: Pot = {
  id: "00000000-0000-0000-0000-0000000000a1",
  clientId: "c1",
  currency: "AED",
  label: "Extended Coaching",
  priceMinor: 300000,
  hours: 30,
  startsOn: "2026-12-01",
  endsOn: "2027-05-31",
  monthly: false,
};
const t = (id: string, date: string, minutes: number) => ({ id, clientId: "c1", date, minutes });

describe("Allowances", () => {
  it("sells into deferred revenue, earns per hour taught, and lets the rest lapse after the exam", () => {
    const src = Allowances.of([pkg], [t("l1", "2026-12-05", 60), t("l2", "2026-12-06", 120)], "2027-06-01");
    expect(src.filter((s) => s.kind === "package")[0].amountMinor).toBe(300000);
    expect(src.filter((s) => s.kind === "release").map((s) => s.amountMinor)).toEqual([10000, 20000]); // AED 100 an hour
    const expiry = src.find((s) => s.kind === "expiry");
    expect(expiry).toMatchObject({ date: "2027-05-31", amountMinor: 270000, revenueAccount: "41900" });
    const entries = JournalRules.plan(src, [], "2027-06-01");
    expect(JournalRules.balanced(entries)).toBe(true);
    const deferred = entries.flatMap((e) => e.lines).filter((l) => l.account === "22000");
    expect(deferred.reduce((n, l) => n + l.creditMinor - l.debitMinor, 0)).toBe(0); // nothing left in deferred
  });
  it("does not lapse before the end day, and never lapses without one", () => {
    expect(Allowances.of([pkg], [], "2027-05-31").some((s) => s.kind === "expiry")).toBe(false);
    expect(Allowances.of([{ ...pkg, endsOn: null }], [], "2030-01-01").some((s) => s.kind === "expiry")).toBe(false);
  });
  it("hours beyond the package are free, and the last hour earns exactly what is left", () => {
    const src = Allowances.of(
      [{ ...pkg, hours: 3, priceMinor: 10000 }],
      [t("a", "2026-12-02", 60), t("b", "2026-12-03", 60), t("c", "2026-12-04", 90), t("d", "2026-12-05", 60)],
      "2026-12-10",
    );
    const rel = src.filter((s) => s.kind === "release");
    expect(rel.map((s) => s.amountMinor)).toEqual([3333, 3333, 3334]); // the 4th lecture earns nothing
    expect(rel.reduce((n, s) => n + s.amountMinor, 0)).toBe(10000);
  });
  it("a monthly fee's days left over at the agreed end are charged by days", () => {
    const month: Pot = { ...pkg, hours: 30, priceMinor: 300_000, startsOn: "2027-04-10", endsOn: "2027-05-20", monthly: true, byDays: true };
    const sales = (pot: Pot) => Allowances.of([pot], [], "2027-05-21").filter((x) => x.kind === "package").map((x) => x.amountMinor);
    expect(sales(month)).toEqual([300_000, 106_452]);
    expect(sales({ ...month, byDays: false })).toEqual([300_000, 300_000]);
  });

  it("a monthly fee renews from the start day: 24 hours a period, unused hours lapse when it ends", () => {
    const month: Pot = { ...pkg, hours: 24, priceMinor: 240000, startsOn: "2026-12-15", endsOn: null, monthly: true };
    const src = Allowances.of([month], [t("n", "2026-12-20", 120), t("d", "2027-01-16", 60)], "2027-01-20");
    expect(src.filter((s) => s.kind === "package").map((s) => [s.date, s.amountMinor])).toEqual([
      ["2026-12-15", 240000],
      ["2027-01-15", 240000],
    ]);
    expect(src.filter((s) => s.kind === "expiry").map((s) => [s.date, s.amountMinor])).toEqual([["2027-01-14", 240000 - 20000]]); // the second period is still running
    expect(src.filter((s) => s.kind === "release").map((s) => s.amountMinor)).toEqual([20000, 10000]);
  });
  it("a start on the 31st renews on the last day of shorter months", () => {
    const month: Pot = { ...pkg, hours: 10, priceMinor: 100000, startsOn: "2027-01-31", endsOn: null, monthly: true };
    expect(
      Allowances.of([month], [], "2027-03-31")
        .filter((s) => s.kind === "package")
        .map((s) => s.date),
    ).toEqual(["2027-01-31", "2027-02-28", "2027-03-31"]);
  });
});
