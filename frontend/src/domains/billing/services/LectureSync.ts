import type { CalBookingDetail } from "@/domains/booking/server/CalComClient";
import type { Agreement, Currency, ItemUnit } from "@/domains/invoices/types";

import type { Lecture, LectureDraft } from "../types";
import { LectureRules } from "./LectureRules";

export interface SyncClient {
  id: string;
  email: string;
  planUnit: ItemUnit | null;
  planFeeMinor: number | null;
  planCurrency: Currency;
}

type SyncBooking = Pick<
  CalBookingDetail,
  "uid" | "start" | "end" | "status" | "attendees" | "metadata" | "eventType" | "rescheduledFromUid" | "rescheduledToUid"
>;

export interface SyncInput {
  bookings: readonly SyncBooking[];
  clients: readonly SyncClient[];
  agreements: readonly Pick<Agreement, "clientId" | "unit" | "rateMinor" | "currency" | "startsOn" | "endsOn" | "archivedAt">[];
  /** The owner's corrected lengths, keyed "clientId:bookingUid". */
  corrections: ReadonlyMap<string, number>;
  /** Hand-logged days not in the ledger yet. */
  logs: readonly { id: string; clientId: string; onDate: string; minutes: number; note: string }[];
  existing: readonly Lecture[];
  freeSlug?: string;
  now: Date;
}

export interface SyncPlan {
  /** An existing row and what Cal.com now says about it. */
  updates: { existing: Lecture; draft: LectureDraft; review: string | null }[];
  inserts: LectureDraft[];
  /** A reschedule: the row keeps its place under the new uid. */
  moves: { clientId: string; from: string; to: string }[];
  /** A calendar booking that matches a lecture typed by hand: not inserted twice; the owner links or keeps both. */
  duplicates: { draft: LectureDraft; manual: Lecture }[];
  /** Bookings whose attendee isn't a client yet. */
  unmatched: { uid: string; start: string; email: string; name: string }[];
}

/** Turns Cal.com's bookings and the hand log into ledger changes. Pure: the same input always gives the same plan, so syncing twice changes nothing. */
export class LectureSync {
  static plan(input: SyncInput): SyncPlan {
    const plan: SyncPlan = { updates: [], inserts: [], moves: [], duplicates: [], unmatched: [] };
    const byEmail = new Map(input.clients.map((c) => [c.email.trim().toLowerCase(), c]));
    const byId = new Map(input.clients.map((c) => [c.id, c]));
    const key = (clientId: string, uid: string) => `${clientId}:${uid}`;
    const held = new Map(input.existing.filter((l) => l.bookingUid).map((l) => [key(l.clientId, l.bookingUid!), l]));
    const manual = input.existing.filter((l) => !l.bookingUid && l.state !== "void");
    const claimed = new Set<string>();

    for (const b of input.bookings) {
      if (b.status === "rejected" || b.status === "pending") continue;
      if (b.status === "cancelled" && b.rescheduledToUid) continue;
      if (input.freeSlug && b.eventType?.slug === input.freeSlug) continue;
      const attendees = b.attendees ?? [];
      const group = attendees.length > 1;
      const matched: { client: SyncClient; absent: boolean }[] = [];
      const fromMeta = !group && b.metadata?.clientId ? byId.get(b.metadata.clientId) : undefined;
      if (fromMeta) matched.push({ client: fromMeta, absent: Boolean(attendees[0]?.absent) });
      else {
        for (const a of attendees) {
          const client = byEmail.get(a.email.trim().toLowerCase());
          if (client) matched.push({ client, absent: Boolean(a.absent) });
          else plan.unmatched.push({ uid: b.uid, start: b.start, email: a.email, name: a.name });
        }
      }
      const start = new Date(b.start);
      const end = new Date(b.end);
      const calendarMinutes = Math.max(0, Math.round((end.getTime() - start.getTime()) / 60_000));
      for (const { client, absent } of matched) {
        const delivery = LectureRules.delivery(b.status, end, input.now, absent);
        const correction = delivery === "delivered" ? (input.corrections.get(key(client.id, b.uid)) ?? null) : null;
        const priced = LectureRules.pricing(client, input.agreements, LectureRules.dayOf(start));
        const draft: LectureDraft = {
          clientId: client.id,
          source: "calendar",
          bookingUid: b.uid,
          sessionLogId: null,
          kind: group ? "group" : "one_on_one",
          course: b.metadata?.course ?? "",
          serviceId: null,
          groupSize: null,
          partySize: 1,
          startsAt: start,
          delivery,
          calendarMinutes,
          minutesOverride: correction,
          // A group lecture has its own price: never the student's one-on-one rate.
          billing: priced.billing,
          rateMinor: group ? null : (priced.rate?.minor ?? null),
          rateUnit: group ? null : (priced.rate?.unit ?? null),
          currency: group ? null : (priced.rate?.currency ?? null),
          note: "",
        };
        claimed.add(key(client.id, b.uid));
        let current = held.get(key(client.id, b.uid));
        if (!current && b.rescheduledFromUid) {
          const old = held.get(key(client.id, b.rescheduledFromUid));
          if (old) {
            plan.moves.push({ clientId: client.id, from: b.rescheduledFromUid, to: b.uid });
            current = old;
          }
        }
        if (current) {
          const incoming = { minutes: correction ?? calendarMinutes, delivery };
          const change = LectureRules.change(current, incoming);
          plan.updates.push({ existing: current, draft, review: change.kind === "review" ? change.reason : null });
          continue;
        }
        const twin = manual.find((m) => m.clientId === client.id && LectureRules.overlaps(m, { startsAt: start, minutes: calendarMinutes }));
        if (twin) plan.duplicates.push({ draft, manual: twin });
        else plan.inserts.push(draft);
      }
    }

    // Hand-logged days from before the ledger: a lecture at midday Dubai time, length as logged. Nothing happens for 0 minutes.
    for (const log of input.logs) {
      const client = byId.get(log.clientId);
      if (!client || log.minutes <= 0) continue;
      const priced = LectureRules.pricing(client, input.agreements, log.onDate);
      plan.inserts.push({
        clientId: client.id,
        source: "manual",
        bookingUid: null,
        sessionLogId: log.id,
        kind: "one_on_one",
        course: "",
        serviceId: null,
        groupSize: null,
        partySize: 1,
        startsAt: new Date(`${log.onDate}T12:00:00+04:00`),
        delivery: "delivered",
        calendarMinutes: null,
        minutesOverride: log.minutes,
        billing: priced.billing,
        rateMinor: priced.rate?.minor ?? null,
        rateUnit: priced.rate?.unit ?? null,
        currency: priced.rate?.currency ?? null,
        note: log.note,
      });
    }
    return plan;
  }
}
