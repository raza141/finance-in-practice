import "server-only";

import type { LedgerEntry } from "@/domains/invoices/types";

import { JournalRepository } from "./JournalRepository";

const RANK = {
  package: 0,
  lecture: 0,
  invoice: 0,
  receipt: 0,
  credit_note: 1,
  write_off: 1,
  hours_credit: 1,
  payment: 2,
  refund: 2,
} as const;

/** A student's account, oldest first, from the same sources the books are posted from: lectures taught, invoices (their non-lecture part), credit notes, payments. */
export class StatementRepository {
  static async entries(clientId: string): Promise<LedgerEntry[]> {
    const journal = JournalRepository.fromEnv();
    if (!journal) return [];
    const sources = await journal.sources(clientId);
    return sources
      .filter((s) => s.amountMinor > 0 && s.kind !== "expense" && s.kind !== "release" && (s.kind !== "expiry" || s.toCredit))
      .map((s): LedgerEntry => {
        // a refund puts money back on the account (its balance rises toward what is owed); everything else listed that is not a charge reduces it
        const charge = s.kind === "lecture" || s.kind === "invoice" || s.kind === "package" || s.kind === "refund";
        return {
          date: s.date,
          kind:
            s.kind === "invoice"
              ? s.memo.startsWith("Receipt")
                ? "receipt"
                : "invoice"
              : s.kind === "expiry"
                ? "hours_credit"
                : (s.kind as LedgerEntry["kind"]),
          documentId: s.documentId ?? s.id,
          number: s.ref ?? null,
          currency: s.currency,
          debitMinor: charge ? s.amountMinor : 0,
          creditMinor: charge ? 0 : s.amountMinor,
          ...(s.description ? { description: s.description } : {}),
          ...(s.hours !== undefined ? { hours: s.hours } : {}),
          ...(s.rateMinor !== undefined ? { rateMinor: s.rateMinor } : {}),
          ...(s.party !== undefined ? { party: s.party, perPersonMinor: s.perPersonMinor } : {}),
        };
      })
      .sort((a, b) => a.date.localeCompare(b.date) || RANK[a.kind] - RANK[b.kind] || a.documentId.localeCompare(b.documentId));
  }
}
