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

/** Turns chosen lectures into proforma lines: one line per course, kind and rate (hours or lectures at the frozen rate), one line per billed cancellation. Pure. */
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
    const groups = new Map<string, Lecture[]>();
    for (const l of [...lectures].sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime())) {
      if (l.delivery === "cancelled" || l.delivery === "no_show") {
        items.push({
          description: `${l.delivery === "no_show" ? "Missed" : "Cancelled"} lecture`,
          detail: DAY.format(l.startsAt),
          period: LectureRules.dayOf(l.startsAt),
          unit: "fee",
          quantity: 1,
          unitMinor: l.amountMinor!,
          amountMinor: l.amountMinor!,
        });
        continue;
      }
      const key = `${l.serviceId ?? l.course}|${l.kind}|${l.groupSize}|${l.partySize}|${l.rateUnit}|${l.rateMinor}`;
      groups.set(key, [...(groups.get(key) ?? []), l]);
    }
    const lines: InvoiceItem[] = [];
    for (const list of groups.values()) {
      const first = list[0];
      const hourly = first.rateUnit === "hour";
      const dates = list.map((l) => DAY.format(l.startsAt));
      // Hours billed: a student who pays for a party of 2 for 1 hour is 2 student-hours at the per-student rate.
      const quantity = hourly ? Math.round((list.reduce((sum, l) => sum + l.minutes * l.partySize, 0) / 60) * 100) / 100 : list.length;
      lines.push({
        description: ProformaBuilder.describe(first),
        ...(first.serviceId && first.serviceCode ? { serviceId: first.serviceId, code: first.serviceCode, pricingSource: "manual" as const } : {}),
        detail: [ProformaBuilder.groupNote(first), dates.length <= 12 ? dates.join(", ") : `${dates.length} lectures`].filter(Boolean).join(". "),
        period: `${LectureRules.dayOf(list[0].startsAt)}/${LectureRules.dayOf(list[list.length - 1].startsAt)}`.replace(/^(.{10})\/\1$/, "$1"),
        unit: hourly ? "hour" : "session",
        quantity,
        unitMinor: first.rateMinor!,
        // The lectures' own frozen amounts, so the proforma total is exactly what the ledger holds (a 1.67 h line may differ from qty x rate by a fil).
        amountMinor: list.reduce((sum, l) => sum + l.amountMinor!, 0),
      });
    }
    return { items: [...lines, ...items], currency };
  }

  /** The service's own name (with "group" when it is a group session); without one, the course or plain "Tutoring". */
  private static describe(l: Lecture): string {
    const name = l.serviceName ?? (l.course || null);
    if (l.kind === "group") return `${name ?? "Tutoring"} (group${l.groupSize ? `, ${l.groupSize} students` : ""})`;
    return name ?? "Tutoring";
  }

  /** A group line says how many students shared the lecture and the price each pays. */
  private static groupNote(l: Lecture): string {
    if (l.kind !== "group" || !l.groupSize || l.rateMinor === null || !l.currency) return "";
    const each = `${InvoiceMath.money(l.rateMinor, l.currency)} per student per hour`;
    return l.partySize > 1 ? `${l.partySize} of ${l.groupSize} students on this invoice, ${each}` : `Group of ${l.groupSize} students, ${each}`;
  }

  static total(items: readonly InvoiceItem[]): number {
    return InvoiceMath.totals(
      items.map((i) => i.amountMinor),
      0,
      0,
    ).totalMinor;
  }
}
