import type { Currency, LedgerEntry } from "../types";
import { InvoiceMath } from "./InvoiceMath";

export interface LedgerRow extends LedgerEntry {
  /** What the client owes after this line (negative = in credit). */
  balanceMinor: number;
}

export interface StatementSection {
  currency: Currency;
  openingMinor: number;
  rows: LedgerRow[];
  closingMinor: number;
}

/** Running balances over a client's ledger, kept per currency (never added across). Pure. */
export class Ledger {
  /** Oldest first, each line with the balance after it. */
  static running(entries: readonly LedgerEntry[]): LedgerRow[] {
    const totals = new Map<Currency, number>();
    return entries.map((entry) => {
      const balanceMinor =
        (totals.get(entry.currency) ?? 0) +
        entry.debitMinor -
        entry.creditMinor;
      totals.set(entry.currency, balanceMinor);
      return { ...entry, balanceMinor };
    });
  }

  /** One calendar month ("YYYY-MM") per currency: opening balance, the month's lines, closing balance. */
  static statement(
    entries: readonly LedgerEntry[],
    month: string,
  ): StatementSection[] {
    return Ledger.range(entries, `${month}-01`, `${month}-31`);
  }

  /** What the client owes at the end of those days, e.g. "AED 1,500.00 and USD 200.00"; empty when nothing. */
  static owed(
    entries: readonly LedgerEntry[],
    from: string | null,
    to: string | null,
  ): string {
    return Ledger.range(entries, from, to)
      .filter((section) => section.closingMinor > 0)
      .map((section) =>
        InvoiceMath.money(section.closingMinor, section.currency),
      )
      .join(" and ");
  }

  /** From a day to a day (either end open) per currency: the balance brought forward, the lines in between, the balance at the end. */
  static range(
    entries: readonly LedgerEntry[],
    from: string | null,
    to: string | null,
  ): StatementSection[] {
    const rows = Ledger.running(entries);
    const currencies = [...new Set(rows.map((row) => row.currency))];
    return currencies
      .map((currency) => {
        const own = rows.filter((row) => row.currency === currency);
        const before = from ? own.filter((row) => row.date < from) : [];
        const inMonth = own.filter(
          (row) => (!from || row.date >= from) && (!to || row.date <= to),
        );
        const openingMinor = before.at(-1)?.balanceMinor ?? 0;
        return {
          currency,
          openingMinor,
          rows: inMonth,
          closingMinor: inMonth.at(-1)?.balanceMinor ?? openingMinor,
        };
      })
      .filter(
        (section) => section.rows.length > 0 || section.openingMinor !== 0,
      );
  }
}
