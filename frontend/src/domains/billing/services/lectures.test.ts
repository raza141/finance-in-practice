import { describe, expect, it } from "vitest";

import type { Lecture } from "../types";
import { LectureContract } from "./LectureContract";
import { LectureRules } from "./LectureRules";

const CLIENT = { id: "c1", planUnit: null, planFeeMinor: null, planCurrency: "AED" as const };
const agreement = (over: Record<string, unknown>) => ({
  clientId: "c1",
  unit: "hour" as const,
  rateMinor: 15000,
  currency: "AED" as const,
  startsOn: "2026-12-01",
  endsOn: null,
  archivedAt: null,
  ...over,
});

describe("LectureRules.pricing", () => {
  it("rates a lecture from the agreement that runs on its own day", () => {
    const list = [agreement({ rateMinor: 12000, startsOn: "2026-12-01", endsOn: "2026-12-14" }), agreement({ rateMinor: 15000, startsOn: "2026-12-15" })];
    expect(LectureRules.pricing(CLIENT, list, "2026-12-10").rate?.minor).toBe(12000);
    expect(LectureRules.pricing(CLIENT, list, "2026-12-20").rate?.minor).toBe(15000);
  });
  it("uses the catalogue price only after the agreement and the client's own plan", () => {
    const cat = { minor: 20000, unit: "hour" as const, currency: "AED" as const };
    expect(LectureRules.pricing(CLIENT, [], "2026-12-10", cat).rate?.minor).toBe(20000);
    expect(LectureRules.pricing(CLIENT, [agreement({})], "2026-12-10", cat).rate?.minor).toBe(15000);
    expect(LectureRules.pricing({ ...CLIENT, planUnit: "hour", planFeeMinor: 9000 }, [], "2026-12-10", cat).rate?.minor).toBe(9000);
    expect(LectureRules.pricing({ ...CLIENT, planUnit: "month" }, [], "2026-12-10", cat).billing).toBe("covered");
  });
  it("covers a monthly-fee or package student even without an hours cap", () => {
    expect(LectureRules.pricing(CLIENT, [agreement({ unit: "month" })], "2026-12-10").billing).toBe("covered");
    expect(LectureRules.pricing(CLIENT, [agreement({ unit: "package" })], "2026-12-10").billing).toBe("covered");
    expect(LectureRules.pricing({ ...CLIENT, planUnit: "month" }, [], "2026-12-10").billing).toBe("covered");
  });
  it("falls back to the client's hourly plan, else needs a rate; a fee never rates a lecture", () => {
    expect(LectureRules.pricing({ ...CLIENT, planUnit: "hour", planFeeMinor: 9000 }, [], "2026-12-10").rate?.minor).toBe(9000);
    expect(LectureRules.pricing(CLIENT, [agreement({ unit: "fee" })], "2026-12-10").rate).toBeNull();
  });
});

describe("LectureRules money and billable", () => {
  it("prices hours pro rata and a session flat", () => {
    expect(LectureRules.amount({ minor: 15000, unit: "hour", currency: "AED" }, 90)).toBe(22500);
    expect(LectureRules.amount({ minor: 20000, unit: "session", currency: "AED" }, 90)).toBe(20000);
  });
  const base = { billing: "per_lecture", delivery: "delivered", billCancelled: false, minutes: 60, state: "unbilled" } as Pick<
    Lecture,
    "billing" | "delivery" | "billCancelled" | "minutes" | "state"
  >;
  it("bills delivered lectures only; cancelled and no-show wait for the owner's choice", () => {
    expect(LectureRules.billable(base)).toBe(true);
    expect(LectureRules.billable({ ...base, delivery: "cancelled" })).toBe(false);
    expect(LectureRules.billable({ ...base, delivery: "cancelled", billCancelled: true })).toBe(true);
    expect(LectureRules.billable({ ...base, delivery: "no_show", billCancelled: true })).toBe(true);
    expect(LectureRules.billable({ ...base, delivery: "scheduled" })).toBe(false);
    expect(LectureRules.billable({ ...base, minutes: 0 })).toBe(false);
    expect(LectureRules.billable({ ...base, billing: "covered" })).toBe(false);
    expect(LectureRules.billable({ ...base, state: "invoiced" })).toBe(false);
  });
});

describe("LectureRules.overlaps", () => {
  const at = (hhmm: string, minutes: number) => ({ startsAt: new Date(`2026-12-09T${hhmm}:00+04:00`), minutes });
  it("catches partial overlap but not back-to-back", () => {
    expect(LectureRules.overlaps(at("17:00", 60), at("17:15", 45))).toBe(true);
    expect(LectureRules.overlaps(at("17:00", 60), at("18:00", 60))).toBe(false);
  });
});

describe("LectureRules.delivery and change", () => {
  const now = new Date("2026-12-09T12:00:00Z");
  it("reads Cal.com's state", () => {
    expect(LectureRules.delivery("accepted", new Date("2026-12-09T10:00:00Z"), now, false)).toBe("delivered");
    expect(LectureRules.delivery("accepted", new Date("2026-12-09T14:00:00Z"), now, false)).toBe("scheduled");
    expect(LectureRules.delivery("cancelled", new Date("2026-12-09T10:00:00Z"), now, false)).toBe("cancelled");
    expect(LectureRules.delivery("accepted", new Date("2026-12-09T10:00:00Z"), now, true)).toBe("no_show");
  });
  const stored = (state: Lecture["state"], billedMinutes: number | null = 60) =>
    ({ state, minutes: 60, delivery: "delivered", billedMinutes, billedDelivery: "delivered" }) as Pick<
      Lecture,
      "state" | "minutes" | "delivery" | "billedMinutes" | "billedDelivery"
    >;
  it("updates unbilled rows silently but flags a billed one whose money could change", () => {
    expect(LectureRules.change(stored("unbilled"), { minutes: 90, delivery: "delivered" }).kind).toBe("silent");
    expect(LectureRules.change(stored("invoiced"), { minutes: 90, delivery: "delivered" }).kind).toBe("review");
    expect(LectureRules.change(stored("on_proforma"), { minutes: 60, delivery: "cancelled" }).kind).toBe("review");
    expect(LectureRules.change(stored("invoiced"), { minutes: 60, delivery: "delivered" }).kind).toBe("silent");
  });
});

describe("LectureContract", () => {
  const ok = { clientId: "11111111-1111-4111-8111-111111111111", date: "2026-12-09", time: "17:00", hours: "1.5", kind: "one_on_one" };
  const now = new Date("2026-12-09T15:00:00Z");
  it("accepts a past lecture in Dubai time", () => {
    const r = LectureContract.parse(ok, "2026-12-09", now);
    expect(r.ok && r.value.startsAt.toISOString()).toBe("2026-12-09T13:00:00.000Z");
    expect(r.ok && r.value.minutes).toBe(90);
  });
  it("refuses the future, a bad length and a group without a rate; an older day is fine", () => {
    expect(LectureContract.parse({ ...ok, date: "2026-12-10" }, "2026-12-09", now).ok).toBe(false);
    expect(LectureContract.parse({ ...ok, date: "2026-12-01" }, "2026-12-09", now).ok).toBe(true);
    expect(LectureContract.parse({ ...ok, hours: "0.1" }, "2026-12-09", now).ok).toBe(false);
    const other = "22222222-2222-4222-8222-222222222222";
    expect(LectureContract.parse({ ...ok, kind: "group", others: other }, "2026-12-09", now).ok).toBe(false); // no rate
    expect(LectureContract.parse({ ...ok, kind: "group", rate: "100" }, "2026-12-09", now).ok).toBe(false); // alone is not a group
    const withOther = LectureContract.parse({ ...ok, kind: "group", rate: "100", others: other }, "2026-12-09", now);
    expect(withOther.ok && withOther.value.others).toEqual([other]);
    const withGuests = LectureContract.parse({ ...ok, kind: "group", rate: "100", guests: "1" }, "2026-12-09", now);
    expect(withGuests.ok && withGuests.value.guests).toBe(1); // a sister who is not in the list
    expect(LectureContract.parse({ ...ok, clientId: "", newName: "" }, "2026-12-09", now).ok).toBe(false);
  });
});

import { LectureSync, type SyncInput } from "./LectureSync";

describe("LectureSync.plan", () => {
  const client = { id: "c1", email: "a@x.com", planUnit: null, planFeeMinor: null, planCurrency: "AED" as const };
  const booking = (over: Record<string, unknown> = {}) => ({
    uid: "u1",
    start: "2026-12-09T09:00:00Z",
    end: "2026-12-09T10:00:00Z",
    status: "accepted",
    attendees: [{ name: "A", email: "A@x.com", timeZone: "Asia/Dubai" }],
    metadata: {},
    eventType: { slug: "session" },
    ...over,
  });
  const input = (over: Partial<SyncInput> = {}): SyncInput => ({
    bookings: [booking()],
    clients: [client],
    agreements: [agreement({})],
    corrections: new Map(),
    logs: [],
    existing: [],
    now: new Date("2026-12-09T12:00:00Z"),
    ...over,
  });
  const stored = (over: Record<string, unknown> = {}) =>
    ({
      id: "l1",
      clientId: "c1",
      bookingUid: "u1",
      source: "calendar",
      state: "unbilled",
      startsAt: new Date("2026-12-09T09:00:00Z"),
      minutes: 60,
      delivery: "delivered",
      billedMinutes: null,
      billedDelivery: null,
      rateFrozen: false,
      ...over,
    }) as unknown as Lecture;

  it("creates one lecture per booking, matched by email, rated from the agreement", () => {
    const plan = LectureSync.plan(input());
    expect(plan.inserts).toHaveLength(1);
    expect(plan.inserts[0]).toMatchObject({ clientId: "c1", delivery: "delivered", calendarMinutes: 60, rateMinor: 15000 });
  });
  it("is idempotent: a booking already in the ledger updates, never inserts", () => {
    const plan = LectureSync.plan(input({ existing: [stored()] }));
    expect(plan.inserts).toHaveLength(0);
    expect(plan.updates).toHaveLength(1);
  });
  it("follows a reschedule instead of making a second lecture", () => {
    const plan = LectureSync.plan(
      input({ bookings: [booking({ status: "cancelled", rescheduledToUid: "u2" }), booking({ uid: "u2", rescheduledFromUid: "u1" })], existing: [stored()] }),
    );
    expect(plan.inserts).toHaveLength(0);
    expect(plan.moves).toEqual([{ clientId: "c1", from: "u1", to: "u2" }]);
  });
  it("flags a billed lecture whose length changed in Cal.com", () => {
    const plan = LectureSync.plan(
      input({
        bookings: [booking({ end: "2026-12-09T10:30:00Z" })],
        existing: [stored({ state: "invoiced", billedMinutes: 60, billedDelivery: "delivered" })],
      }),
    );
    expect(plan.updates[0].review).toMatch(/60 to 90/);
  });
  it("does not insert a booking that duplicates a hand-typed lecture; it lists the pair", () => {
    const manual = stored({ id: "m1", bookingUid: null, source: "manual", startsAt: new Date("2026-12-09T09:10:00Z") });
    const plan = LectureSync.plan(input({ existing: [manual] }));
    expect(plan.inserts).toHaveLength(0);
    expect(plan.duplicates).toHaveLength(1);
  });
  it("makes a row per attendee for a group, with no rate of its own; lists strangers as unmatched", () => {
    const plan = LectureSync.plan(
      input({
        bookings: [
          booking({
            attendees: [
              { name: "A", email: "a@x.com", timeZone: "x" },
              { name: "Z", email: "z@x.com", timeZone: "x" },
            ],
          }),
        ],
      }),
    );
    expect(plan.inserts).toHaveLength(1);
    expect(plan.inserts[0]).toMatchObject({ kind: "group", rateMinor: null });
    expect(plan.unmatched).toHaveLength(1);
  });
  it("skips the free diagnostic and a rejected booking; imports hand-logged days at midday", () => {
    const plan = LectureSync.plan(
      input({
        freeSlug: "30min",
        bookings: [booking({ eventType: { slug: "30min" } }), booking({ uid: "u3", status: "rejected" })],
        logs: [{ id: "s1", clientId: "c1", onDate: "2026-12-09", minutes: 90, note: "" }],
      }),
    );
    expect(plan.inserts).toHaveLength(1);
    expect(plan.inserts[0]).toMatchObject({ source: "manual", sessionLogId: "s1", minutesOverride: 90 });
  });
});

import { ProformaBuilder } from "./ProformaBuilder";

describe("ProformaBuilder", () => {
  const lec = (over: Record<string, unknown> = {}) =>
    ({
      id: "x",
      partySize: 1,
      state: "unbilled",
      billing: "per_lecture",
      rateMinor: 15000,
      rateUnit: "hour",
      currency: "AED",
      amountMinor: 15000,
      delivery: "delivered",
      billCancelled: false,
      minutes: 60,
      course: "CFA L1",
      kind: "one_on_one",
      startsAt: new Date("2026-12-09T13:00:00Z"),
      ...over,
    }) as unknown as Lecture;
  it("one line per lecture in date order, each with its own date", () => {
    const r = ProformaBuilder.items([
      lec({ startsAt: new Date("2026-12-09T13:00:00Z") }),
      lec({ startsAt: new Date("2026-12-11T13:00:00Z"), minutes: 90, amountMinor: 22500 }),
      lec({ startsAt: new Date("2026-12-20T13:00:00Z"), rateMinor: 17500, amountMinor: 17500 }),
    ]);
    if (typeof r === "string") throw new Error(r);
    expect(r.items.map((i) => [i.quantity, i.unitMinor, i.amountMinor])).toEqual([
      [1, 15000, 15000],
      [1.5, 15000, 22500],
      [1, 17500, 17500],
    ]);
    expect(r.items.map((i) => i.period)).toEqual(["2026-12-09", "2026-12-11", "2026-12-20"]);
    expect(ProformaBuilder.total(r.items)).toBe(55000);
  });
  it("keeps a group line apart and bills a chosen cancellation as its own fee line", () => {
    const r = ProformaBuilder.items([
      lec(),
      lec({ kind: "group", groupSize: 2, partySize: 2, rateMinor: 9000, amountMinor: 18000 }),
      lec({ delivery: "cancelled", billCancelled: true, amountMinor: 5000 }),
    ]);
    if (typeof r === "string") throw new Error(r);
    expect(r.items.map((i) => i.description)).toEqual(["CFA L1", "CFA L1 (group: 2 students × AED 90.00)", "Cancelled lecture"]);
    // two students at 90 each for one hour: 1 hour at 180
    expect(r.items[1]).toMatchObject({ quantity: 1, unitMinor: 18000, amountMinor: 18000 });
    expect(r.items[2].unit).toBe("fee");
  });
  it("refuses a lecture that is billed, has no rate, is a free cancellation, or mixes currencies", () => {
    expect(typeof ProformaBuilder.items([lec({ state: "invoiced" })])).toBe("string");
    expect(typeof ProformaBuilder.items([lec({ rateMinor: null, amountMinor: null })])).toBe("string");
    expect(typeof ProformaBuilder.items([lec({ delivery: "cancelled" })])).toBe("string");
    expect(typeof ProformaBuilder.items([lec(), lec({ currency: "USD" })])).toBe("string");
    expect(typeof ProformaBuilder.items([])).toBe("string");
  });
});
