import { ACCOUNT, type Entry, type Line, type Posted, type Source } from "../types";

const sameLines = (a: readonly Line[], b: readonly Line[]) => {
  const norm = (lines: readonly Line[]) =>
    lines
      .map((l) => `${l.account}:${l.debitMinor}:${l.creditMinor}`)
      .sort()
      .join("|");
  return norm(a) === norm(b);
};

/**
 * The posting rules, one place. Pure. Only things that happen post: a lecture taught, an invoice's non-lecture lines, a credit note, a payment.
 *   lecture delivered (or a billed cancellation)  Dr Accounts receivable / Cr Tutoring fees (Cancellation fees)
 *   invoice (or a quick receipt), its non-lecture part  Dr Accounts receivable / Cr Tutoring fees
 *   credit note                                   Dr Tutoring fees / Cr Accounts receivable
 *   payment                                       Dr Bank (or Cash) / Cr Accounts receivable up to what the student owes, the rest Cr Student credit
 * A student's money in advance is used up by what they are charged next: Dr Student credit / Cr Accounts receivable, in the same entry as the charge.
 * Who owes what is worked out per student and currency in date order, so every entry is a function of the sources alone.
 * Documents that only ask for money (quotes, proformas, statements) post nothing, and an invoice's lecture lines were already booked when taught.
 * A source that stops qualifying (voided, removed) is undone by one reversing entry dated the day it is noticed; one whose entry would now differ
 * (amount changed, or an earlier charge shifted what a payment clears) is reversed and posted again as the next revision. Nothing is ever edited.
 */
export class JournalRules {
  /** One source on its own, with no student balance in play. */
  static lines(source: Source["kind"], amountMinor: number, revenue: string = ACCOUNT.REVENUE, method: Source["method"] = "bank"): Line[] {
    if (source === "expense" || source === "release" || source === "expiry" || source === "refund" || source === "write_off")
      throw new Error("an expense is posted from its own account and funding");
    const money = method === "cash" ? ACCOUNT.CASH : ACCOUNT.BANK;
    const [debit, credit] =
      source === "invoice" || source === "lecture" || source === "package"
        ? ([ACCOUNT.AR, revenue] as const)
        : source === "credit_note"
          ? ([revenue, ACCOUNT.AR] as const)
          : ([money, ACCOUNT.AR] as const);
    return [
      { account: debit, debitMinor: amountMinor, creditMinor: 0 },
      { account: credit, debitMinor: 0, creditMinor: amountMinor },
    ];
  }

  /** What each source's entry should be, given what its student owed and held in credit when it happened. */
  static desired(sources: readonly Source[]): Map<string, Line[]> {
    return JournalRules.walk(sources).out;
  }

  /** What each student (per currency) owes and holds in credit once everything is counted, for refusing a refund or write-off larger than either. */
  static position(sources: readonly Source[], clientId: string, currency: string): { owedMinor: number; creditMinor: number } {
    return (
      JournalRules.walk(sources).positions.get(`${clientId}|${currency}`) ?? {
        owedMinor: 0,
        creditMinor: 0,
      }
    );
  }

  private static walk(sources: readonly Source[]) {
    const out = new Map<string, Line[]>();
    const positions = new Map<string, { owedMinor: number; creditMinor: number }>();
    // same day: charges first, then credits, then money in, and money handed back last, so a refund never runs ahead of the payment it returns
    const rank = (s: Source) => (s.kind === "refund" ? 3 : s.kind === "payment" ? 2 : s.kind === "credit_note" || s.kind === "write_off" || s.toCredit ? 1 : 0);
    const groups = new Map<string, Source[]>();
    for (const s of sources) {
      if (s.amountMinor <= 0) continue;
      if (s.kind === "expense") {
        const from = s.funding === "cash" ? ACCOUNT.CASH : s.funding === "owner" ? ACCOUNT.CAPITAL : ACCOUNT.BANK;
        out.set(`${s.kind}:${s.id}`, [
          {
            account: s.account ?? "55000",
            debitMinor: s.amountMinor,
            creditMinor: 0,
          },
          { account: from, debitMinor: 0, creditMinor: s.amountMinor },
        ]);
        continue;
      }
      if (s.kind === "release" || (s.kind === "expiry" && !s.toCredit)) {
        // earning what was taken in advance: it never touches the student's balance
        out.set(`${s.kind}:${s.id}`, [
          {
            account: ACCOUNT.DEFERRED,
            debitMinor: s.amountMinor,
            creditMinor: 0,
          },
          {
            account: s.revenueAccount ?? ACCOUNT.REVENUE,
            debitMinor: 0,
            creditMinor: s.amountMinor,
          },
        ]);
        continue;
      }
      if (!s.clientId) {
        out.set(`${s.kind}:${s.id}`, JournalRules.lines(s.kind, s.amountMinor, s.revenueAccount, s.method));
        continue;
      }
      const g = `${s.clientId}|${s.currency}`;
      groups.set(g, [...(groups.get(g) ?? []), s]);
    }
    for (const list of groups.values()) {
      list.sort((a, b) => a.date.localeCompare(b.date) || rank(a) - rank(b) || a.id.localeCompare(b.id));
      let owed = 0;
      let credit = 0;
      for (const s of list) {
        const lines: Line[] = [];
        const add = (account: string, debitMinor: number, creditMinor: number) =>
          debitMinor + creditMinor > 0 && lines.push({ account, debitMinor, creditMinor });
        if (s.kind === "payment") {
          const toOwed = Math.min(s.amountMinor, Math.max(owed, 0));
          add(s.method === "cash" ? ACCOUNT.CASH : ACCOUNT.BANK, s.amountMinor, 0);
          add(ACCOUNT.AR, 0, toOwed);
          add(ACCOUNT.CREDIT, 0, s.amountMinor - toOwed);
          owed -= toOwed;
          credit += s.amountMinor - toOwed;
        } else if (s.kind === "credit_note") {
          add(s.revenueAccount ?? ACCOUNT.REVENUE, s.amountMinor, 0);
          add(ACCOUNT.AR, 0, s.amountMinor);
          owed -= s.amountMinor;
        } else if (s.kind === "expiry") {
          // hours left on a replaced package, given back: they settle what the student owes, and the rest is theirs in credit (nothing is earned)
          const toOwed = Math.min(s.amountMinor, Math.max(owed, 0));
          add(ACCOUNT.DEFERRED, s.amountMinor, 0);
          add(ACCOUNT.AR, 0, toOwed);
          add(ACCOUNT.CREDIT, 0, s.amountMinor - toOwed);
          owed -= toOwed;
          credit += s.amountMinor - toOwed;
        } else if (s.kind === "refund") {
          // money handed back out of the student's credit; anything beyond it is paid out against nothing held, so it is owed back
          const fromCredit = Math.min(credit, s.amountMinor);
          add(ACCOUNT.CREDIT, fromCredit, 0);
          add(ACCOUNT.AR, s.amountMinor - fromCredit, 0);
          add(s.method === "cash" ? ACCOUNT.CASH : ACCOUNT.BANK, 0, s.amountMinor);
          credit -= fromCredit;
          owed += s.amountMinor - fromCredit;
        } else if (s.kind === "write_off") {
          // a balance given up on, only up to what is owed
          const part = Math.min(s.amountMinor, Math.max(owed, 0));
          add(ACCOUNT.BAD_DEBTS, part, 0);
          add(ACCOUNT.AR, 0, part);
          owed -= part;
        } else {
          const used = Math.min(credit, s.amountMinor);
          add(ACCOUNT.AR, s.amountMinor, 0);
          add(s.revenueAccount ?? ACCOUNT.REVENUE, 0, s.amountMinor);
          add(ACCOUNT.CREDIT, used, 0);
          add(ACCOUNT.AR, 0, used);
          owed += s.amountMinor - used;
          credit -= used;
        }
        out.set(`${s.kind}:${s.id}`, lines);
      }
      const [clientId, currency] = list[0] ? [list[0].clientId, list[0].currency] : ["", ""];
      positions.set(`${clientId}|${currency}`, {
        owedMinor: owed,
        creditMinor: credit,
      });
    }
    return { out, positions };
  }

  /** The entries still to write so the journal matches the sources. */
  static plan(sources: readonly Source[], posted: readonly Posted[], today: string, closedThrough: string | null = null): Entry[] {
    // Nothing is dated in a closed period: a change to it lands on the first open day.
    const open = (date: string) => (closedThrough && date <= closedThrough ? JournalRules.nextDay(closedThrough) : date);
    const key = (kind: string, id: string) => `${kind}:${id}`;
    const byKey = new Map<string, Posted[]>();
    for (const p of posted) byKey.set(key(p.source, p.sourceId), [...(byKey.get(key(p.source, p.sourceId)) ?? []), p]);
    const live = new Map(sources.map((s) => [key(s.kind, s.id), s]));
    const wanted = JournalRules.desired(sources);
    const entries: Entry[] = [];

    for (const k of new Set([...byKey.keys(), ...live.keys()])) {
      const history = byKey.get(k) ?? [];
      const source = live.get(k);
      const reversed = new Set(history.filter((p) => p.kind === "reversal").map((p) => p.revision));
      const active = history.filter((p) => p.kind === "post" && !reversed.has(p.revision)).sort((a, b) => b.revision - a.revision)[0];
      const target = source ? (wanted.get(k) ?? []) : [];
      const same = active !== undefined ? sameLines(active.lines, target) : target.length === 0;
      if (active && !same) {
        entries.push({
          source: active.source,
          sourceId: active.sourceId,
          kind: "reversal",
          revision: active.revision,
          clientId: active.clientId,
          currency: active.currency,
          // Undoing an entry to replace it keeps the original day, so the month nets out; undoing one for good (voided, removed) is dated the day it is noticed.
          date: open(source && target.length > 0 ? active.date : today),
          memo: `Reversal: ${active.memo}`.slice(0, 200),
          lines: active.lines.map((l) => ({
            account: l.account,
            debitMinor: l.creditMinor,
            creditMinor: l.debitMinor,
          })),
        });
      }
      if (source && target.length > 0 && !same) {
        entries.push({
          source: source.kind,
          sourceId: source.id,
          kind: "post",
          revision: Math.max(0, ...history.map((p) => p.revision)) + 1,
          clientId: source.clientId,
          currency: source.currency,
          date: open(source.date),
          memo: source.memo,
          lines: target,
        });
      }
    }
    return entries;
  }

  /** The day after a YYYY-MM-DD. */
  static nextDay(date: string): string {
    return new Date(Date.parse(`${date}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
  }

  /** Debits equal credits, for the trial balance and for tests. */
  static balanced(entries: readonly Pick<Entry, "lines">[]): boolean {
    const sum = (f: (l: Line) => number) => entries.reduce((n, e) => n + e.lines.reduce((m, l) => m + f(l), 0), 0);
    return sum((l) => l.debitMinor) === sum((l) => l.creditMinor);
  }
}
