import type { Currency } from "@/domains/invoices/types";

/** The accounts the app posts to by itself; the rest of the chart is for the owner's own entries. */
export const ACCOUNT = {
  BANK: "11001",
  CASH: "11002",
  AR: "12000",
  CREDIT: "21000",
  DEFERRED: "22000",
  CAPITAL: "31000",
  DRAWINGS: "32000",
  REVENUE: "41000",
  CANCELLATION_FEES: "41900",
  BAD_DEBTS: "55100",
} as const;
export type Account = string;

/** A document or payment that belongs in the books, as the invoices tables hold it. */
export interface Source {
  kind: "invoice" | "credit_note" | "payment" | "lecture" | "expense" | "package" | "release" | "expiry" | "refund" | "write_off";
  id: string;
  clientId: string | null;
  currency: Currency;
  /** YYYY-MM-DD. */
  date: string;
  amountMinor: number;
  memo: string;
  /** Where a lecture's revenue goes when it is not ordinary tuition (a billed cancellation or no-show). */
  revenueAccount?: Account;
  /** For a payment: how the money arrived. Cash goes to Cash in hand, anything else to the bank. */
  method?: "bank" | "cash" | "card";
  /** An expense or drawing: the account it is charged to, and where the money came from (the owner paying personally is their capital put in). */
  account?: Account;
  funding?: "bank" | "cash" | "owner";
  /** What a statement shows for it: the document or receipt number, where to open it, a description, and a lecture's hours and rate per hour (per person times people). */
  ref?: string | null;
  documentId?: string;
  description?: string;
  hours?: number;
  rateMinor?: number;
  /** An expiry whose value goes back to the student (against what they owe, the rest as credit) instead of to the business. */
  toCredit?: boolean;
  /** A group lecture: how many students, and what each is charged per hour. */
  party?: number;
  perPersonMinor?: number;
}

export interface Line {
  account: Account;
  debitMinor: number;
  creditMinor: number;
}

export interface Entry {
  source: Source["kind"];
  sourceId: string;
  kind: "post" | "reversal";
  /** 1 for the first posting of a source; a source whose amount changed is reversed and posted again as the next revision. */
  revision: number;
  clientId: string | null;
  currency: Currency;
  date: string;
  memo: string;
  lines: Line[];
}

/** What the journal already holds for a source: its posting, if any, and whether it was reversed. */
export interface Posted {
  source: Source["kind"];
  sourceId: string;
  kind: "post" | "reversal";
  revision: number;
  /** The day the entry was dated (YYYY-MM-DD). */
  date: string;
  clientId: string | null;
  currency: Currency;
  memo: string;
  lines: Line[];
}

export interface MonthRow {
  currency: Currency;
  month: string;
  revenueMinor: number;
  invoicedMinor: number;
  collectedMinor: number;
  /** What students owed at the end of that month. */
  outstandingMinor: number;
}

export interface Receivable {
  clientId: string | null;
  clientName: string;
  currency: Currency;
  owedMinor: number;
  /** Oldest unpaid invoice's due date, if any. */
  oldestDue: string | null;
}
