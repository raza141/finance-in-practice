import { InvoiceMath } from "@/domains/invoices/services/InvoiceMath";
import type { Currency, InvoiceItem } from "@/domains/invoices/types";

import type { Lecture } from "../types";
import { LectureRules } from "./LectureRules";

const DAY = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "Asia/Dubai" });

/** Lectures to put on a proforma: not yet on any document, a per-lecture price known, and either taught, still to come (prepaid), or a cancelled one the owner chose to bill. */
export function proformaProblem(l: Lecture): string | null {
  if (l.state !== "unbilled" || l.billing !== "per_lecture") return "already billed or included in a monthly fee";
  if (l.rateMinor === null || !l.rateUnit || !l.currency || l.amountMinor === null) return "no rate yet";
  if (l.delivery === "cancelled" || l.delivery === "no_show") return l.billCancelled ? null : "cancelled and not billed";
  if (l.delivery === "delivered") return l.minutes > 0 ? null : "didn't happen";
  return l.minutes > 0 ? null : "no length";
}

/** Turns chosen lectures into proforma lines: one line per lecture in date order (hours or the lecture at its frozen rate), one per billed cancellation. Pure. */
export class ProformaBuilder {
  static items(lectures: readonly Lecture[]): { items: InvoiceItem[]; currency: Currency } | string {
    if (lectures.length === 0) return "Pick at least one lecture.";
    for (const l of lectures) {
      const problem = proformaProblem(l);
      if (problem) return `${DAY.format(l.startsAt)}: ${problem}.`;
    }
    const currency = lectures[0].currency!;
    if (lectures.some((l) => l.currency !== currency)) return "These lectures are in different currencies: make one proforma per currency.";

    const items: InvoiceItem[] = [];
    const lines: InvoiceItem[] = [];
    for (const l of [...lectures].sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime())) {
      if (l.delivery === "cancelled" || l.delivery === "no_show") {
        items.push({
          description: `${l.delivery === "no_show" ? "Missed" : "Cancelled"} lecture`,
          period: LectureRules.dayOf(l.startsAt),
          unit: "fee",
          quantity: 1,
          unitMinor: l.amountMinor!,
          amountMinor: l.amountMinor!,
        });
        continue;
      }
      // One line per lecture, in date order: the date is its Period, so nothing is merged and every line can be checked against the calendar.
      const hourly = l.rateUnit === "hour";
      lines.push({
        description: ProformaBuilder.describe(l),
        ...(l.serviceId && l.serviceCode ? { serviceId: l.serviceId, code: l.serviceCode, pricingSource: "manual" as const } : {}),
        period: LectureRules.dayOf(l.startsAt),
        unit: hourly ? "hour" : "session",
        quantity: hourly ? Math.round((l.minutes / 60) * 100) / 100 : 1,
        // A party of 2 at AED 100 each is AED 200 an hour; the description says how it is made up.
        unitMinor: hourly ? l.rateMinor! * l.partySize : l.rateMinor!,
        amountMinor: l.amountMinor!,
      });
    }
    return { items: [...lines, ...items], currency };
  }

  /** The service's own name; a group says how many students share the hour and what each pays. Without a service: the course or plain "Tutoring". */
  private static describe(l: Lecture): string {
    const name = l.serviceName ?? (l.course || "Tutoring");
    if (l.kind !== "group" || !l.currency || l.rateMinor === null) return name;
    return l.partySize > 1 ? `${name} (group: ${l.partySize} students × ${InvoiceMath.money(l.rateMinor, l.currency)})` : `${name} (group)`;
  }

  static total(items: readonly InvoiceItem[]): number {
    return InvoiceMath.totals(
      items.map((i) => i.amountMinor),
      0,
      0,
    ).totalMinor;
  }
}
