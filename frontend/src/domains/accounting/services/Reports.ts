import type { Currency } from "@/domains/invoices/types";

export interface AccountBalance {
  currency: Currency;
  code: string;
  name: string;
  kind: "asset" | "liability" | "equity" | "revenue" | "expense";
  debitMinor: number;
  creditMinor: number;
}

export interface ReportLine {
  code: string;
  name: string;
  minor: number;
}

/** The statements, as sums over the journal's account totals. Never stored, so they cannot drift from the journal. Pure. */
export class Reports {
  private static lines(rows: readonly AccountBalance[], kind: AccountBalance["kind"], debitNormal: boolean): ReportLine[] {
    return rows
      .filter((r) => r.kind === kind)
      .map((r) => ({ code: r.code, name: r.name, minor: debitNormal ? r.debitMinor - r.creditMinor : r.creditMinor - r.debitMinor }))
      .filter((l) => l.minor !== 0)
      .sort((a, b) => a.code.localeCompare(b.code));
  }

  /** Revenue less expenses for the rows given (a period's movements). */
  static income(rows: readonly AccountBalance[]) {
    const revenue = Reports.lines(rows, "revenue", false);
    const expenses = Reports.lines(rows, "expense", true);
    const sum = (l: readonly ReportLine[]) => l.reduce((n, x) => n + x.minor, 0);
    return { revenue, expenses, revenueMinor: sum(revenue), expensesMinor: sum(expenses), profitMinor: sum(revenue) - sum(expenses) };
  }

  /** Assets, liabilities and equity at a day (the rows are everything up to it). Profit to date is equity too; the two sides must match to the fils. */
  static balanceSheet(rows: readonly AccountBalance[]) {
    const assets = Reports.lines(rows, "asset", true);
    const liabilities = Reports.lines(rows, "liability", false);
    const equity = Reports.lines(rows, "equity", false);
    const profitMinor = Reports.income(rows).profitMinor;
    const sum = (l: readonly ReportLine[]) => l.reduce((n, x) => n + x.minor, 0);
    const assetsMinor = sum(assets);
    const rightMinor = sum(liabilities) + sum(equity) + profitMinor;
    return {
      assets,
      liabilities,
      equity,
      profitMinor,
      assetsMinor,
      liabilitiesMinor: sum(liabilities),
      equityMinor: sum(equity) + profitMinor,
      balanced: assetsMinor === rightMinor,
    };
  }
}
