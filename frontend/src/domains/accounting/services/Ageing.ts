import type { Currency } from "@/domains/invoices/types";

import type { Source } from "../types";

export interface Aged {
  clientId: string;
  currency: Currency;
  owedMinor: number;
  /** What is still owed by how old the charge is: 0-7, 8-30, 31-60, over 60 days. */
  buckets: [number, number, number, number];
  /** The date of the oldest charge still unpaid. */
  oldest: string | null;
}

const daysBetween = (from: string, to: string) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);

/**
 * Who owes what, and for how long. A student's payments and credit notes pay off their oldest charges first; what is left is aged from the day of the
 * charge. Money paid ahead is not owed, so it is not listed. Pure.
 */
export class Ageing {
  static of(sources: readonly Source[], today: string): Aged[] {
    const groups = new Map<string, Source[]>();
    for (const s of sources) {
      if (!s.clientId || s.amountMinor <= 0 || s.kind === "expense" || s.kind === "release" || (s.kind === "expiry" && !s.toCredit)) continue;
      const key = `${s.clientId}|${s.currency}`;
      groups.set(key, [...(groups.get(key) ?? []), s]);
    }
    const out: Aged[] = [];
    for (const [key, list] of groups) {
      const [clientId, currency] = key.split("|") as [string, Currency];
      // payments, credit notes, write-offs and hours credited settle charges; a refund hands money back, so it settles nothing
      let paid = list
        .filter((s) => s.kind === "payment" || s.kind === "credit_note" || s.kind === "write_off" || s.kind === "expiry")
        .reduce((n, s) => n + s.amountMinor, 0);
      paid -= list.filter((s) => s.kind === "refund").reduce((n, s) => n + s.amountMinor, 0);
      paid = Math.max(paid, 0);
      const buckets: Aged["buckets"] = [0, 0, 0, 0];
      let oldest: string | null = null;
      let owed = 0;
      for (const charge of list
        .filter((s) => s.kind === "lecture" || s.kind === "invoice" || s.kind === "package")
        .sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id))) {
        const used = Math.min(paid, charge.amountMinor);
        paid -= used;
        const left = charge.amountMinor - used;
        if (left <= 0) continue;
        const days = Math.max(0, daysBetween(charge.date, today));
        buckets[days <= 7 ? 0 : days <= 30 ? 1 : days <= 60 ? 2 : 3] += left;
        owed += left;
        oldest ??= charge.date;
      }
      if (owed > 0) out.push({ clientId, currency, owedMinor: owed, buckets, oldest });
    }
    return out.sort((a, b) => b.owedMinor - a.owedMinor);
  }
}
