import { describe, expect, it } from "vitest";

import { Ageing } from "./Ageing";
import { Allowances, type Pot } from "./Allowances";
import { JournalRules } from "./JournalRules";
import { Reports, type AccountBalance } from "./Reports";
import type { Source } from "../types";

const base = { clientId: "c1", currency: "AED" as const };
const pay = (id: string, date: string, amountMinor: number): Source => ({ ...base, kind: "payment", id, date, amountMinor, memo: id, method: "bank" });
const lecture = (id: string, date: string, amountMinor: number): Source => ({ ...base, kind: "lecture", id, date, amountMinor, memo: id });
const pot: Pot = {
  id: "00000000-0000-0000-0000-0000000000a1",
  clientId: "c1",
  currency: "AED",
  label: "Pack",
  priceMinor: 300000,
  hours: 30,
  startsOn: "2026-12-01",
  endsOn: "2027-05-31",
  monthly: false,
};
const t = (id: string, date: string, minutes: number) => ({ id, clientId: "c1", date, minutes });
const net = (entries: ReturnType<typeof JournalRules.plan>, account: string) =>
  entries
    .flatMap((e) => e.lines)
    .filter((l) => l.account === account)
    .reduce((n, l) => n + l.debitMinor - l.creditMinor, 0);

describe("student credit", () => {
  it("is used up by the next lecture and an advance never shows as owed", () => {
    const src = [pay("p", "2026-12-01", 100000), lecture("l", "2026-12-08", 15000)];
    const entries = JournalRules.plan(src, [], "2026-12-10");
    expect(net(entries, "12000")).toBe(0); // charged and settled from credit
    expect(net(entries, "21000")).toBe(-85000); // 1,000 held, 150 used
    expect(Ageing.of(src, "2026-12-10")).toEqual([]);
  });
  it("a refund hands back credit: Dr Student credit / Cr Bank, and settles nothing in ageing", () => {
    const refund: Source = { ...base, kind: "refund", id: "r", date: "2026-12-09", amountMinor: 85000, memo: "refund", method: "bank" };
    const src = [pay("p", "2026-12-01", 100000), lecture("l", "2026-12-08", 15000), refund];
    const entries = JournalRules.plan(src, [], "2026-12-10");
    expect(JournalRules.balanced(entries)).toBe(true);
    expect(net(entries, "21000")).toBe(0);
    expect(net(entries, "11001")).toBe(100000 - 85000);
    expect(Ageing.of(src, "2026-12-10")).toEqual([]); // the 150 lecture is still covered by what was kept
    expect(JournalRules.position(src, "c1", "AED")).toEqual({ owedMinor: 0, creditMinor: 0 });
  });
  it("a refund beyond the credit held is owed back, never a negative credit", () => {
    const refund: Source = { ...base, kind: "refund", id: "r", date: "2026-12-02", amountMinor: 30000, memo: "refund", method: "cash" };
    const entries = JournalRules.plan([pay("p", "2026-12-01", 20000), refund], [], "2026-12-10");
    expect(net(entries, "21000")).toBe(0);
    expect(net(entries, "12000")).toBe(10000); // 100 paid out that was not held
    expect(net(entries, "11002")).toBe(-30000);
  });
});

describe("refund ordering and ageing", () => {
  it("a refund on the same day as the payment it returns never runs ahead of it, whatever the ids", () => {
    const refund: Source = { ...base, kind: "refund", id: "a-first", date: "2026-12-02", amountMinor: 60000, memo: "refund", method: "bank" };
    const src = [refund, pay("z-last", "2026-12-02", 100000)];
    const entries = JournalRules.plan(src, [], "2026-12-10");
    expect(net(entries, "12000")).toBe(0); // no false receivable
    expect(net(entries, "21000")).toBe(-40000);
    expect(JournalRules.position(src, "c1", "AED")).toEqual({ owedMinor: 0, creditMinor: 40000 });
  });
  it("paying 1,000 against 400 of lectures and refunding the 600 left over leaves nothing owed in ageing", () => {
    const refund: Source = { ...base, kind: "refund", id: "r", date: "2026-12-09", amountMinor: 60000, memo: "refund", method: "bank" };
    const src = [lecture("l1", "2026-12-02", 20000), lecture("l2", "2026-12-03", 20000), pay("p", "2026-12-04", 100000), refund];
    expect(Ageing.of(src, "2026-12-10")).toEqual([]);
    const entries = JournalRules.plan(src, [], "2026-12-10");
    expect(net(entries, "12000")).toBe(0);
    expect(net(entries, "21000")).toBe(0);
  });
});

describe("write-off", () => {
  it("clears what is owed into Bad debts, only up to what is owed", () => {
    const w: Source = { ...base, kind: "write_off", id: "w", date: "2026-12-09", amountMinor: 99999, memo: "w" };
    const src = [lecture("l", "2026-12-08", 15000), w];
    const entries = JournalRules.plan(src, [], "2026-12-10");
    expect(JournalRules.balanced(entries)).toBe(true);
    expect(net(entries, "12000")).toBe(0);
    expect(net(entries, "55100")).toBe(15000);
    expect(Ageing.of(src, "2026-12-10")).toEqual([]);
  });
});

describe("an unpaid package that expires", () => {
  it("books the revenue against the receivable, which stays visible until it is written off, leaving profit at nothing", () => {
    const src = [...Allowances.of([pot], [], "2027-06-01")];
    const entries = JournalRules.plan(src, [], "2027-06-01");
    expect(net(entries, "12000")).toBe(300000); // still owed, still in ageing
    expect(Ageing.of(src, "2027-06-01")[0]?.owedMinor).toBe(300000);
    const w: Source = { ...base, kind: "write_off", id: "w", date: "2027-06-02", amountMinor: 300000, memo: "w" };
    const after = JournalRules.plan([...src, w], [], "2027-06-02");
    expect(net(after, "12000")).toBe(0);
    const balances: AccountBalance[] = ["41900", "55100"].map((code) => ({
      code,
      name: code,
      currency: "AED",
      kind: code === "41900" ? "revenue" : "expense",
      debitMinor: after
        .flatMap((e) => e.lines)
        .filter((l) => l.account === code)
        .reduce((n, l) => n + l.debitMinor, 0),
      creditMinor: after
        .flatMap((e) => e.lines)
        .filter((l) => l.account === code)
        .reduce((n, l) => n + l.creditMinor, 0),
    })) as AccountBalance[];
    expect(Reports.income(balances).profitMinor).toBe(0);
  });
});

describe("a package replaced early", () => {
  const closed = (lapse: "forfeit" | "credit" | "rollover", end = "2026-12-20"): Pot => ({ ...pot, endsOn: end, lapse });
  const taught = [t("l1", "2026-12-05", 600)]; // 10 of 30 hours
  it("forfeit: the unused value goes to Cancellation fees at once", () => {
    const src = Allowances.of([closed("forfeit")], taught, "2026-12-20");
    expect(src.find((s) => s.kind === "expiry")).toMatchObject({ amountMinor: 200000, revenueAccount: "41900", date: "2026-12-20" });
  });
  it("credit: a paid package gives the unused value back as Student credit, which the next charge uses", () => {
    const src = [pay("p", "2026-12-01", 300000), ...Allowances.of([closed("credit")], taught, "2026-12-20"), lecture("n", "2026-12-21", 15000)];
    const entries = JournalRules.plan(src, [], "2026-12-22");
    expect(JournalRules.balanced(entries)).toBe(true);
    expect(net(entries, "41900")).toBe(0); // nothing earned from the credited hours
    expect(net(entries, "22000")).toBe(0);
    expect(net(entries, "21000")).toBe(-(200000 - 15000)); // credited 2,000, 150 used by the next lecture
    expect(net(entries, "12000")).toBe(0);
  });
  it("credit: an unpaid package cancels what was owed instead of creating credit", () => {
    const src = Allowances.of([closed("credit")], taught, "2026-12-20");
    const entries = JournalRules.plan(src, [], "2026-12-20");
    expect(net(entries, "12000")).toBe(300000 - 200000); // the 1,000 taught stays owed
    expect(net(entries, "21000")).toBe(0);
  });
  it("rollover: nothing lapses, and the new package earns its price plus what was left on the old one", () => {
    const old = closed("rollover");
    const next: Pot = {
      ...pot,
      id: "00000000-0000-0000-0000-0000000000a2",
      priceMinor: 100000,
      hours: 10,
      startsOn: "2026-12-20",
      endsOn: null,
      rolledFrom: old.id,
    };
    const src = Allowances.of([old, next], [...taught, t("n1", "2026-12-22", 3000)], "2026-12-23");
    expect(src.some((s) => s.kind === "expiry")).toBe(false);
    const [release] = src.filter((s) => s.kind === "release" && s.id === "n1");
    expect(release.amountMinor).toBe(300000); // 20 h left + 10 h bought = 30 h worth 3,000; 50 h taught: all of it is earned, nothing more
    expect(src.filter((s) => s.kind === "package" && s.id === next.id)[0].amountMinor).toBe(100000); // the sale still charges only the new price
  });
  it("rollover follows the old package: a lecture back-dated into it changes what carries, so Deferred revenue never drifts", () => {
    const old = closed("rollover");
    const next: Pot = {
      ...pot,
      id: "00000000-0000-0000-0000-0000000000a2",
      priceMinor: 100000,
      hours: 10,
      startsOn: "2026-12-20",
      endsOn: null,
      rolledFrom: old.id,
    };
    const lectures = [...taught, t("late", "2026-12-10", 300), t("n1", "2026-12-22", 4200)]; // 5 h back-dated into the old package; then 70 h on the new
    const src = Allowances.of([old, next], lectures, "2026-12-23");
    const entries = JournalRules.plan(
      [pay("p1", "2026-12-01", 300000), pay("p2", "2026-12-20", 100000), ...src].map((x) => ({ ...x })),
      [],
      "2026-12-23",
    );
    expect(JournalRules.balanced(entries)).toBe(true);
    expect(net(entries, "22000")).toBe(0); // 4,000 sold, 4,000 earned: nothing stranded, nothing over-released
    expect(net(entries, "41000")).toBe(-400000);
  });
  it("a chain A to B to C rolls the leftover forward each time and ends with Deferred revenue at nothing", () => {
    const a: Pot = { ...pot, id: "00000000-0000-0000-0000-0000000000a1", hours: 10, priceMinor: 100000, endsOn: "2026-12-10", lapse: "rollover" };
    const b: Pot = {
      ...pot,
      id: "00000000-0000-0000-0000-0000000000a2",
      hours: 10,
      priceMinor: 100000,
      startsOn: "2026-12-11",
      endsOn: "2026-12-20",
      lapse: "rollover",
      rolledFrom: a.id,
    };
    const c: Pot = {
      ...pot,
      id: "00000000-0000-0000-0000-0000000000a3",
      hours: 10,
      priceMinor: 100000,
      startsOn: "2026-12-21",
      endsOn: null,
      rolledFrom: b.id,
    };
    // A: 4 h used (6 h carried, worth 600). B: 10 + 6 = 16 h worth 1,600, 6 h used (10 h carried, worth 1,000). C: 10 + 10 = 20 h worth 2,000, all used.
    const lectures = [t("a1", "2026-12-02", 240), t("b1", "2026-12-12", 360), t("c1", "2026-12-22", 1200)];
    const src = Allowances.of([a, b, c], lectures, "2026-12-30");
    expect(src.some((s) => s.kind === "expiry")).toBe(false);
    const earnedOf = (id: string) => src.find((s) => s.kind === "release" && s.id === id)?.amountMinor;
    expect(earnedOf("a1")).toBe(40000);
    expect(earnedOf("b1")).toBe(60000); // 1,600 spread over 16 h = 100 an hour
    expect(earnedOf("c1")).toBe(200000);
    const pays = [pay("p1", "2026-12-01", 100000), pay("p2", "2026-12-11", 100000), pay("p3", "2026-12-21", 100000)];
    const entries = JournalRules.plan([...pays, ...src], [], "2026-12-30");
    expect(JournalRules.balanced(entries)).toBe(true);
    expect(net(entries, "22000")).toBe(0);
    expect(net(entries, "41000")).toBe(-300000);
  });
});

describe("package usage", () => {
  it("lists the lectures taught inside each period, including hours beyond the package", () => {
    const small: Pot = { ...pot, hours: 2, priceMinor: 20000 };
    const [u] = Allowances.usage([small], [t("a", "2026-12-02", 60), t("b", "2026-12-03", 90)], "2026-12-10");
    expect(u.usedMinutes).toBe(120);
    expect(u.totalMinutes).toBe(120);
    expect(u.lectures.map((l) => [l.id, l.minutes, l.coveredMinutes])).toEqual([
      ["a", 60, 60],
      ["b", 90, 60],
    ]);
  });
});
