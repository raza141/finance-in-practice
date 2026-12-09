import { ACCOUNT, type Entry, type Line, type Posted, type Source } from "../types";

/**
 * The posting rules, one place. Pure. Only things that happen post: a lecture taught, an invoice's non-lecture lines, a credit note, a payment.
 *   lecture delivered (or a billed cancellation)  Dr Accounts receivable / Cr Tutoring fees (Cancellation fees)
 *   invoice (or a quick receipt), its non-lecture part  Dr Accounts receivable / Cr Tutoring fees
 *   credit note                                   Dr Tutoring fees / Cr Accounts receivable
 *   payment                                       Dr Bank and cash / Cr Accounts receivable
 * Documents that only ask for money (quotes, proformas, statements) post nothing, and an invoice's lecture lines were already booked when taught.
 * A source that stops qualifying (voided, removed) is undone by one reversing entry dated the day it is noticed; one whose amount changed is reversed and
 * posted again as the next revision. Nothing is ever edited.
 */
export class JournalRules {
  static lines(source: Source["kind"], amountMinor: number, revenue: string = ACCOUNT.REVENUE): Line[] {
    const [debit, credit] =
      source === "invoice" || source === "lecture"
        ? ([ACCOUNT.AR, revenue] as const)
        : source === "credit_note"
          ? ([revenue, ACCOUNT.AR] as const)
          : ([ACCOUNT.BANK, ACCOUNT.AR] as const);
    return [
      { account: debit, debitMinor: amountMinor, creditMinor: 0 },
      { account: credit, debitMinor: 0, creditMinor: amountMinor },
    ];
  }

  /** The entries still to write so the journal matches the sources. */
  static plan(sources: readonly Source[], posted: readonly Posted[], today: string): Entry[] {
    const key = (kind: string, id: string) => `${kind}:${id}`;
    const amountOf = (p: Posted) => p.lines.reduce((n, l) => n + l.debitMinor, 0);
    const byKey = new Map<string, Posted[]>();
    for (const p of posted) byKey.set(key(p.source, p.sourceId), [...(byKey.get(key(p.source, p.sourceId)) ?? []), p]);
    const live = new Map(sources.map((s) => [key(s.kind, s.id), s]));
    const entries: Entry[] = [];

    for (const k of new Set([...byKey.keys(), ...live.keys()])) {
      const history = byKey.get(k) ?? [];
      const source = live.get(k);
      const reversed = new Set(history.filter((p) => p.kind === "reversal").map((p) => p.revision));
      const active = history.filter((p) => p.kind === "post" && !reversed.has(p.revision)).sort((a, b) => b.revision - a.revision)[0];
      const target = source && source.amountMinor > 0 ? source.amountMinor : 0;
      const same = active !== undefined && amountOf(active) === target;
      if (active && !same) {
        entries.push({
          source: active.source,
          sourceId: active.sourceId,
          kind: "reversal",
          revision: active.revision,
          clientId: active.clientId,
          currency: active.currency,
          date: today,
          memo: `Reversal: ${active.memo}`.slice(0, 200),
          lines: active.lines.map((l) => ({ account: l.account, debitMinor: l.creditMinor, creditMinor: l.debitMinor })),
        });
      }
      if (source && target > 0 && !same) {
        entries.push({
          source: source.kind,
          sourceId: source.id,
          kind: "post",
          revision: Math.max(0, ...history.map((p) => p.revision)) + 1,
          clientId: source.clientId,
          currency: source.currency,
          date: source.date,
          memo: source.memo,
          lines: JournalRules.lines(source.kind, target, source.revenueAccount),
        });
      }
    }
    return entries;
  }

  /** Debits equal credits, for the trial balance and for tests. */
  static balanced(entries: readonly Pick<Entry, "lines">[]): boolean {
    const sum = (f: (l: Line) => number) => entries.reduce((n, e) => n + e.lines.reduce((m, l) => m + f(l), 0), 0);
    return sum((l) => l.debitMinor) === sum((l) => l.creditMinor);
  }
}
