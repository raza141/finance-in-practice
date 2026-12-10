import type { DocumentType } from "@/domains/settings/types";

export type { DocumentType };

/** "sent" is shown as Issued. Quotes also end as accepted, declined or superseded (by a revision); "expired" and "overdue" are derived from dates. */
export type InvoiceStatus = "draft" | "sent" | "paid" | "void" | "accepted" | "declined" | "superseded";
export type Currency = "AED" | "USD" | "PKR" | "GBP" | "EUR";

/** How a line is billed (labels, default rates and layouts in Settings). Milestones belong to consultancy layouts; "fee" is a fixed project fee. */
export type ItemUnit = "month" | "session" | "hour" | "package" | "milestone" | "fee";
/** Units on documents issued before migration 029; shown as issued, never offered for new lines. */
export type LegacyUnit = "on-demand" | "contract";

/** "custom" counts `termsDays`; "date" keeps the typed due date. "monthly" and "after_delivery" are kept for documents issued before migration 030. */
export type PaymentTerms = "upfront" | "on_receipt" | "net7" | "net14" | "net30" | "custom" | "date" | "monthly" | "after_delivery";
export type PaymentMethod = "bank" | "cash" | "card";
export type DocumentLayout = "standard" | "consultancy";

/** The extra sections of a consultancy document; the line items are its Fees. */
export interface ConsultancySections {
  scope: string;
  deliverables: string;
  expenses: string;
  assumptions: string;
}

/** Where a line's price came from, recorded when the line is saved. */
export type PricingSource = "agreement" | "catalogue" | "manual";

export interface InvoiceItem {
  /** A service or course title, or a one-off description. */
  description: string;
  /** Optional second line under the title. Absent on invoices issued before 013. */
  detail?: string;
  /**
   * What the line is for: "2026-10" (a month), "2026-10-09" (a day), "2026-10-01/2026-11-30"
   * (a range), or text ("To be agreed" on quotes; older documents have free text).
   */
  period?: string;
  /** The catalogue service, with its code copied at the time (absent on custom and older lines). */
  serviceId?: string;
  code?: string;
  /** Absent on lines saved before migration 032. */
  pricingSource?: PricingSource;
  agreementId?: string;
  /** On an invoice made from a quote: the quote line (0-based) this line came from. */
  sourceLine?: number;
  /** Absent on invoices issued before 013. */
  unit?: ItemUnit | LegacyUnit;
  /** Up to two decimals (e.g. 1.5 hours). */
  quantity: number;
  unitMinor: number;
  amountMinor: number;
}

export interface InvoiceTotals {
  subtotalMinor: number;
  discountMinor: number;
  taxMinor: number;
  totalMinor: number;
}

/** What the invoice form saves (validated). Totals are derived from it server-side. */
export interface InvoiceInput {
  docType: DocumentType;
  /** Receipt -> the invoice it pays; credit note -> the invoice it credits; invoice -> the quote it came from. */
  relatedId: string | null;
  bookingUid: string | null;
  /** The saved client this bills, if any; the contact fields below are the snapshot printed. */
  clientId: string | null;
  clientName: string;
  clientEmail: string;
  clientPhone: string;
  clientAddress: string;
  currency: Currency;
  items: InvoiceItem[];
  discountMinor: number;
  /** Basis points: 500 = 5%. */
  taxRateBp: number;
  trn: string;
  /** YYYY-MM-DD. Invoices with day-count terms are re-dated from the issue date when issued; quotes: valid until. */
  dueDate: string;
  notes: string;
  paymentInstructions: string;
  /** The bank shown under "Payment information"; its details are snapshotted on save. */
  bankAccountId: string | null;
  paymentTerms: PaymentTerms;
  /** Days to pay with "custom" terms; null otherwise. */
  termsDays: number | null;
  /** A pasted card / online payment URL; printed as "Pay online" when card payments are on in Settings. */
  paymentLink: string;
  layout: DocumentLayout;
  sections: ConsultancySections;
  /** Repeats monthly: "Create this month's drafts" copies it forward. */
  recurring: boolean;
  /** Quotes only: the quote is an agreement; accepting it online creates the client agreement. */
  agreement: QuoteAgreement | null;
}

/** What a quote agrees beyond its lines: when it runs and the hours included a month (051_quote_agreements). */
export interface QuoteAgreement {
  /** YYYY-MM-DD. */
  startsOn: string;
  /** YYYY-MM-DD, e.g. the exam date; null = open. */
  endsOn: string | null;
  /** Monthly lines: hours included each month (unused hours don't carry over); null = no limit. */
  hoursPerMonth: number | null;
}

/** An agreed rate for one client, service, basis and currency over dates (migration 032). */
export interface AgreementInput {
  serviceId: string;
  unit: ItemUnit;
  currency: Currency;
  rateMinor: number;
  /** YYYY-MM-DD; no end = open. */
  startsOn: string;
  endsOn: string | null;
  /** Agreed terms, or null to use the client's or the business default. */
  paymentTerms: Extract<PaymentTerms, "on_receipt" | "net7" | "net14" | "net30" | "custom"> | null;
  termsDays: number | null;
  /** e.g. "Billed on the 1st". */
  schedule: string;
  /** Scope or included services. */
  scope: string;
  /** Monthly agreements: hours included each month (unused hours don't carry over); null = no limit. */
  hoursPerMonth: number | null;
}

export interface Agreement extends AgreementInput {
  id: string;
  clientId: string;
  serviceCode: string;
  serviceName: string;
  archivedAt: Date | null;
  /** When the student accepted it in their portal; null = not yet. */
  acceptedAt: Date | null;
}

export type ApprovalMethod = "email" | "whatsapp" | "signed" | "verbal" | "other" | "online";

/** How a quote was accepted, recorded by hand. A link is a pointer to evidence, never proof by itself. */
export interface QuoteAcceptanceInput {
  acceptedAt: Date;
  approver: string;
  method: ApprovalMethod;
  notes: string;
  /** https only; never fetched. */
  evidenceUrl: string | null;
}

export interface QuoteAcceptance extends QuoteAcceptanceInput {
  recordedBy: string;
  recordedAt: Date;
}

export interface Invoice extends InvoiceInput, InvoiceTotals {
  id: string;
  /** Snapshot of the bank when last saved; null on older invoices or when none was chosen. */
  bank: BankDetails | null;
  /** Null for drafts; frozen at issue, e.g. "FIP-INV-2026-0002" (older: "FIP-2026-0001"). */
  number: string | null;
  /** The related document's number, for display ("Payment for FIP-INV-…"). */
  relatedNumber: string | null;
  /** On a payment receipt: the payment it confirms. */
  paymentId: string | null;
  /** On a recurring copy: the document it was copied from. */
  recursFrom: string | null;
  /** On a quote revision: the quote it replaces, and that quote's number. */
  supersedesId: string | null;
  supersedesNumber: string | null;
  /** On an accepted quote: how it was accepted. */
  acceptance: QuoteAcceptance | null;
  /** Manual extension of the client link ("Resend link"). */
  linkValidUntil: Date | null;
  token: string;
  status: InvoiceStatus;
  /** YYYY-MM-DD in Dubai, set when issued. */
  issueDate: string | null;
  createdAt: Date;
  sentAt: Date | null;
  paidAt: Date | null;
  voidedAt: Date | null;
  /** Sum of `payments`. */
  paidMinor: number;
  /** Sum of issued credit notes against this invoice. Balance due = total - paid - credited. */
  creditedMinor: number;
  /** Oldest first. */
  payments: InvoicePayment[];
  /** On a receipt: the payment it confirms (date, amount, method, reference). */
  receiptPayment: InvoicePayment | null;
  /** Times the client opened the invoice link (admin views excluded). */
  viewCount: number;
  firstViewedAt: Date | null;
  lastViewedAt: Date | null;
}

/** Money received against an invoice, e.g. an advance or the balance. */
export interface InvoicePayment {
  id: string;
  amountMinor: number;
  /** YYYY-MM-DD, the day the money arrived. */
  paidOn: string;
  note: string;
  method: PaymentMethod;
  /** Bank transfer or provider reference. */
  reference: string;
  /** Uploaded proof (receipt screenshot), if any. */
  proofUrl: string | null;
  /** The payment receipt issued for it. */
  receiptId: string | null;
}

/** One line of a document's history: created, issued, shared, paid… */
export interface DocumentEvent {
  at: Date;
  actor: string;
  event: string;
  detail: string;
}

export interface InvoiceSummary {
  id: string;
  docType: DocumentType;
  creditedMinor: number;
  number: string | null;
  status: InvoiceStatus;
  clientName: string;
  currency: Currency;
  totalMinor: number;
  issueDate: string | null;
  dueDate: string;
  createdAt: Date;
  lastEmailedAt: Date | null;
  firstViewedAt: Date | null;
  paidMinor: number;
}

export type EmailKind = "invoice" | "confirmation";

export interface EmailLogEntry {
  id: string;
  kind: EmailKind;
  toEmail: string;
  subject: string;
  invoiceId: string | null;
  bookingUid: string | null;
  providerId: string | null;
  sentAt: Date;
}

/** A booking confirmation to email (validated). */
export interface ConfirmationInput {
  bookingUid: string | null;
  clientName: string;
  clientEmail: string;
  /** Session start, ISO instant. */
  start: string;
  durationMinutes: number;
  /** IANA zone the client sees the time in. */
  clientTimeZone: string;
  topic: string;
  /** Meeting link (http/https) or a place. */
  location: string;
  note: string;
}

/** Values to prefill a form with, from a Cal.com booking. Strings as the inputs take them. */
export interface BookingPrefill {
  bookingUid: string;
  clientName: string;
  clientEmail: string;
  clientTimeZone: string;
  /** YYYY-MM-DD and HH:mm in clientTimeZone. */
  date: string;
  time: string;
  durationMinutes: number;
  topic: string;
  location: string;
}

/** Invoice money for one currency, for the admin dashboard. Months are Dubai calendar months. */
export interface CurrencyStats {
  currency: Currency;
  paidThisMonthMinor: number;
  paidLastMonthMinor: number;
  /** Issued and unpaid. */
  pendingCount: number;
  pendingMinor: number;
  /** Unpaid past the due date (a subset of pending). */
  overdueCount: number;
  overdueMinor: number;
}

export interface InvoiceDashboard {
  /** Only currencies that have invoices. */
  currencies: CurrencyStats[];
  drafts: number;
  /** Sent quotes still within their valid-until date. */
  quotesAwaiting: number;
  /** Recurring invoices whose next month has no draft yet. */
  recurringDue: number;
  /** Paid totals for the last six months (current included), "YYYY-MM" in Dubai. */
  paidByMonth: { month: string; currency: Currency; totalMinor: number }[];
}

/** One line of a client's account: a charge (debit) or what reduces it (credit). */
export interface LedgerEntry {
  /** YYYY-MM-DD. */
  date: string;
  kind: "lecture" | "package" | "invoice" | "receipt" | "credit_note" | "payment" | "refund" | "write_off" | "hours_credit";
  /** The document to open (the lecture's own id for a lecture, which has none). */
  documentId: string;
  number: string | null;
  currency: Currency;
  debitMinor: number;
  creditMinor: number;
  /** What the line says on a statement. */
  description?: string;
  /** A lecture's hours and its rate per hour (per person times people for a group). */
  hours?: number;
  rateMinor?: number;
  party?: number;
  perPersonMinor?: number;
}

/** An issued document as its client sees it in the student portal: no notes, events or proofs. */
export interface ClientDocument {
  id: string;
  docType: Extract<DocumentType, "invoice" | "receipt" | "credit_note">;
  number: string | null;
  status: InvoiceStatus;
  currency: Currency;
  totalMinor: number;
  /** Still to pay (invoices only; 0 otherwise). */
  balanceMinor: number;
  issueDate: string;
  /** The public link, or null once it has expired (DocumentAccess). */
  token: string | null;
  /** Quantities on its `hour` and `session` lines; negative on a credit note. Payment receipts carry 0 (their invoice counts). */
  hours: number;
  sessions: number;
}

export interface ClientDashboard {
  total: number;
  newThisMonth: number;
  /** Clients on each payment-plan basis. */
  byPlan: Record<ItemUnit, number>;
  /** Monthly plans: fee x courses (at least one), per currency. */
  expectedMonthly: { currency: Currency; totalMinor: number }[];
}

export interface ClientInput {
  name: string;
  email: string;
  phone: string;
  address: string;
  /** Course titles the client is enrolled in. */
  courses: string[];
  /** Payment plan: how they are billed, and the fee per hour / month / contract. */
  planUnit: ItemUnit | null;
  planFeeMinor: number | null;
  planCurrency: Currency;
  /** e.g. "3 instalments", "due on the 1st". */
  planNotes: string;
  /** The client's usual terms; null = the business default from Settings. */
  paymentTerms: AgreementInput["paymentTerms"];
  termsDays: number | null;
}

export interface Client extends ClientInput {
  id: string;
}

export interface BankDetails {
  bankName: string;
  accountTitle: string;
  accountNumber: string;
  iban: string;
  branch: string;
  swift: string;
}

export interface BankAccount extends BankDetails {
  id: string;
  isDefault: boolean;
}
