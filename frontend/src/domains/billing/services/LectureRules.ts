import { Allowance } from "@/domains/students/services/Allowance";
import type { Agreement, Currency, ItemUnit } from "@/domains/invoices/types";

import type { Delivery, Lecture, LectureBilling, Rate } from "../types";

type RuleAgreement = Pick<Agreement, "clientId" | "unit" | "rateMinor" | "currency" | "startsOn" | "endsOn" | "archivedAt">;
interface RuleClient {
  id: string;
  planUnit: ItemUnit | null;
  planFeeMinor: number | null;
  planCurrency: Currency;
}

/** The rules that decide what a lecture is, whether it is billed and at what rate. Pure. */
export class LectureRules {
  static minutes(l: { minutesOverride: number | null; calendarMinutes: number | null }): number {
    return l.minutesOverride ?? l.calendarMinutes ?? 0;
  }

  /** Two lectures of one client share time: warn, never merge. Adjacent (17:00-18:00, 18:00-19:00) is not an overlap. */
  static overlaps(a: { startsAt: Date; minutes: number }, b: { startsAt: Date; minutes: number }): boolean {
    const aEnd = a.startsAt.getTime() + Math.max(a.minutes, 1) * 60_000;
    const bEnd = b.startsAt.getTime() + Math.max(b.minutes, 1) * 60_000;
    return a.startsAt.getTime() < bEnd && b.startsAt.getTime() < aEnd;
  }

  /** Cal.com's booking state as a lecture's: a cancelled booking is cancelled, an absent attendee a no-show, an accepted one delivered once it has ended. */
  static delivery(status: string, end: Date, now: Date, absent: boolean): Delivery {
    if (status === "cancelled") return "cancelled";
    if (absent) return "no_show";
    return end.getTime() <= now.getTime() ? "delivered" : "scheduled";
  }

  /**
   * Covered (a monthly fee or package pays for it: its hours still count but it is never billed per lecture) or per lecture with a rate:
   * the client's agreement running on the lecture's own day, else their plan, Then the catalogue price of the service chosen (one-on-one, per hour). No rate known: null, shown as "Needs rate". A fixed
   * fee or milestone agreement is never a per-hour price, so it does not rate a lecture.
   */
  static pricing(
    client: RuleClient,
    agreements: readonly RuleAgreement[],
    date: string,
    catalogue: Rate | null = null,
  ): { billing: LectureBilling; rate: Rate | null } {
    const running = agreements.filter((a) => a.clientId === client.id && !a.archivedAt && a.startsOn <= date && (a.endsOn === null || a.endsOn >= date));
    if (running.some((a) => a.unit === "month" || a.unit === "package")) return { billing: "covered", rate: null };
    const priced = running.find((a) => (a.unit === "hour" || a.unit === "session") && a.rateMinor > 0);
    if (priced) return { billing: "per_lecture", rate: { minor: priced.rateMinor, unit: priced.unit as Rate["unit"], currency: priced.currency } };
    if (client.planUnit === "month" || client.planUnit === "package") return { billing: "covered", rate: null };
    if ((client.planUnit === "hour" || client.planUnit === "session") && client.planFeeMinor && client.planFeeMinor > 0) {
      return { billing: "per_lecture", rate: { minor: client.planFeeMinor, unit: client.planUnit, currency: client.planCurrency } };
    }
    return { billing: "per_lecture", rate: catalogue };
  }

  /** Money for a lecture: an hourly rate over its length, or a flat price per session. */
  static amount(rate: Rate, minutes: number, party = 1): number {
    return rate.unit === "hour" ? Math.round((rate.minor * minutes * party) / 60) : rate.minor;
  }

  /** Cancelled and no-show lectures are free unless the owner chose to bill them; a lecture of 0 minutes didn't happen. */
  static billable(l: Pick<Lecture, "billing" | "delivery" | "billCancelled" | "minutes" | "state">): boolean {
    if (l.billing !== "per_lecture" || l.state !== "unbilled") return false;
    if (l.delivery === "cancelled" || l.delivery === "no_show") return l.billCancelled;
    return l.delivery === "delivered" && l.minutes > 0;
  }

  /**
   * What a fresh sync means for a stored lecture. Not yet on a document: take the new figures silently. Already on a proforma or
   * invoice: never edited, only flagged when the money could change (length or whether it happened); a move to another time is silent.
   */
  static change(
    stored: Pick<Lecture, "state" | "minutes" | "delivery" | "billedMinutes" | "billedDelivery">,
    incoming: { minutes: number; delivery: Delivery },
  ): { kind: "silent" } | { kind: "review"; reason: string } {
    if (stored.state === "unbilled" || stored.state === "covered" || stored.state === "void") return { kind: "silent" };
    const minutes = stored.billedMinutes ?? stored.minutes;
    const delivery = stored.billedDelivery ?? stored.delivery;
    if (incoming.delivery !== delivery && (incoming.delivery === "cancelled" || delivery === "cancelled")) {
      return { kind: "review", reason: incoming.delivery === "cancelled" ? "cancelled after billing" : "no longer cancelled" };
    }
    if (incoming.minutes !== minutes) return { kind: "review", reason: `length changed from ${minutes} to ${incoming.minutes} min` };
    return { kind: "silent" };
  }

  /** The Dubai calendar day of an instant. */
  static dayOf(iso: string | Date): string {
    return Allowance.dateOf(typeof iso === "string" ? iso : iso.toISOString());
  }
}
