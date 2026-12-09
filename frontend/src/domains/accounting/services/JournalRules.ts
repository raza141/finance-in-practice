import { ACCOUNT, type Entry, type Line, type Posted, type Source } from "../types";

/**
 * The posting rules, one place. Pure.
 *   invoice (or a quick receipt)  Dr Accounts receivable / Cr Tutoring revenue
 *   credit note                   Dr Tutoring revenue / Cr Accounts receivable
 *   payment                       Dr Bank and cash / Cr Accounts receivable
 * A source that stops qualifying (voided, payment removed) is undone by one reversing entry dated the day it is noticed; nothing is edited.
 * Quotes and proformas are not sources: they post nothing.
 */
export class JournalRules {
  static lines(source: Source["kind"], amountMinor: number): Line[] {
    const [debit, credit] =
      source === "invoice"
        ? ([ACCOUNT.AR, ACCOUNT.REVENUE] as const)
        : source === "credit_note"
          ? ([ACCOUNT.REVENUE, ACCOUNT.AR] as const)
          : ([ACCOUNT.BANK, ACCOUNT.AR] as const);
    return [
      { account: debit, debitMinor: amountMinor, creditMinor: 0 },
      { account: credit, debitMinor: 0, creditMinor: amountMinor },
    ];
  }

  /** The entries still to write so the journal matches the sources: new postings, and reversals of postings whose source is gone. */
  static plan(sources: readonly Source[], posted: readonly Posted[], today: string): Entry[] {
    const key = (kind: string, id: string) => `${kind}:${id}`;
    const have = new Set(posted.filter((p) => p.kind === "post").map((p) => key(p.source, p.sourceId)));
    const reversed = new Set(posted.filter((p) => p.kind === "reversal").map((p) => key(p.source, p.sourceId)));
    const live = new Set(sources.map((s) => key(s.kind, s.id)));
    const entries: Entry[] = [];

    for (const s of sources) {
      if (s.amountMinor <= 0 || have.has(key(s.kind, s.id))) continue;
      entries.push({
        source: s.kind,
        sourceId: s.id,
        kind: "post",
        clientId: s.clientId,
        currency: s.currency,
        date: s.date,
        memo: s.memo,
        lines: JournalRules.lines(s.kind, s.amountMinor),
      });
    }
    for (const p of posted) {
      const k = key(p.source, p.sourceId);
      if (p.kind !== "post" || live.has(k) || reversed.has(k)) continue;
      entries.push({
        source: p.source,
        sourceId: p.sourceId,
        kind: "reversal",
        clientId: p.clientId,
        currency: p.currency,
        date: today,
        memo: `Reversal: ${p.memo}`.slice(0, 200),
        lines: p.lines.map((l) => ({ account: l.account, debitMinor: l.creditMinor, creditMinor: l.debitMinor })),
      });
    }
    return entries;
  }

  /** Debits equal credits, for the trial balance and for tests. */
  static balanced(entries: readonly Pick<Entry, "lines">[]): boolean {
    const sum = (f: (l: Line) => number) => entries.reduce((n, e) => n + e.lines.reduce((m, l) => m + f(l), 0), 0);
    return sum((l) => l.debitMinor) === sum((l) => l.creditMinor);
  }
}
