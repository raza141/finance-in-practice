import { ZonedCalendar } from "@/domains/booking/services/ZonedCalendar";

import type {
  AgreementInput,
  ApprovalMethod,
  BankDetails,
  Client,
  ClientInput,
  ConfirmationInput,
  ConsultancySections,
  Currency,
  DocumentLayout,
  DocumentType,
  InvoiceInput,
  InvoiceItem,
  ItemUnit,
  LegacyUnit,
  PaymentMethod,
  PaymentTerms,
  PricingSource,
  QuoteAcceptanceInput,
  QuoteAgreement,
} from "../types";
import { InvoiceMath } from "./InvoiceMath";

export type InvoiceField = keyof InvoiceInput;
export type InvoiceFieldErrors = Partial<Record<InvoiceField, string>>;
export type ConfirmationField = keyof ConfirmationInput | "date" | "time";
export type ConfirmationFieldErrors = Partial<Record<ConfirmationField, string>>;
export type ClientFieldErrors = Partial<Record<keyof ClientInput, string>>;
export type BankFieldErrors = Partial<Record<keyof BankDetails, string>>;

type Parsed<T, E> = { ok: true; input: T } | { ok: false; errors: E };

/** A payment as the admin form submits it, validated. */
export interface PaymentInput {
  amountMinor: number;
  paidOn: string;
  note: string;
  method: PaymentMethod;
  reference: string;
  /** One per rendered form: a second submit of the same form records nothing. */
  submissionKey: string | null;
}

/** A Quick Receipt as the form submits it, validated. */
export interface QuickReceiptInput {
  client: Pick<InvoiceInput, "clientId" | "clientName" | "clientEmail" | "clientPhone">;
  currency: Currency;
  service: string;
  payment: PaymentInput;
}

/** A line item as the form submits it (JSON in the hidden `items` field). */
export interface DraftItem {
  description: string;
  detail: string;
  period: string;
  unit: string;
  quantity: string;
  unitPrice: string;
  /** Catalogue link and price source, as the form tracked them; the server re-checks them. */
  serviceId?: string;
  pricingSource?: string;
  agreementId?: string;
  sourceLine?: number;
}

export type AgreementFieldErrors = Partial<Record<keyof AgreementInput, string>>;
export type AcceptanceFieldErrors = Partial<Record<keyof QuoteAcceptanceInput, string>>;

/** Terms with their day count, as the priority chain resolves them. */
export interface TermsChoice {
  terms: PaymentTerms;
  days: number | null;
}

/**
 * Validation at the server-action boundary for the invoice and confirmation
 * forms. Same limits as the CHECKs in migration 012. Pure.
 */
export class InvoiceContract {
  static readonly CURRENCIES: readonly Currency[] = ["AED", "USD", "PKR", "GBP", "EUR"];
  static readonly DEFAULT_TIME_ZONE = "Asia/Dubai";
  /** Billing basis of a line, as named on the form. The word printed after a quantity comes from Settings. */
  static readonly UNITS: Readonly<Record<ItemUnit, string>> = {
    month: "Monthly",
    session: "Per session",
    hour: "Hourly",
    package: "Package",
    milestone: "Milestone",
    fee: "Fixed fee",
  };
  /** Units on documents issued before migration 029, printed as issued. */
  static readonly LEGACY_UNITS: Readonly<Record<LegacyUnit, string>> = { "on-demand": "on demand", contract: "contract" };
  static readonly DOC_TYPES: readonly DocumentType[] = ["invoice", "receipt", "quote", "credit_note", "proforma"];
  static readonly PAYMENT_TERMS: Readonly<Record<PaymentTerms, string>> = {
    upfront: "Paid upfront",
    on_receipt: "Due on receipt",
    net7: "Net 7 days",
    net14: "Net 14 days",
    net30: "Net 30 days",
    custom: "Custom days",
    date: "Due by date",
    monthly: "Monthly",
    after_delivery: "Pay after delivery",
  };
  /** Terms offered for new documents; the rest stay valid on documents that already use them. */
  static readonly OFFERED_TERMS: readonly PaymentTerms[] = ["on_receipt", "net7", "net14", "net30", "custom", "date"];
  /** Days from issue to due for each term; "custom" uses the document's own count, "date" has none. */
  private static readonly TERM_DAYS: Readonly<Record<Exclude<PaymentTerms, "custom" | "date">, number>> = {
    upfront: 0,
    on_receipt: 0,
    net7: 7,
    net14: 14,
    net30: 30,
    monthly: 7,
    after_delivery: 30,
  };
  static readonly PAYMENT_METHODS: Readonly<Record<PaymentMethod, string>> = { bank: "Bank transfer", cash: "Cash", card: "Card / online link" };
  static readonly PRICING_SOURCES: Readonly<Record<PricingSource, string>> = { agreement: "Agreement", catalogue: "Catalogue", manual: "Manual" };
  static readonly APPROVAL_METHODS: Readonly<Record<ApprovalMethod, string>> = {
    email: "Email",
    whatsapp: "WhatsApp",
    signed: "Signed quote",
    verbal: "Verbal / call",
    other: "Other",
    online: "Accepted online",
  };
  /** Bases billed as one fixed amount: the quantity is always 1 and the form hides it. */
  static readonly FIXED_UNITS: readonly ItemUnit[] = ["fee", "milestone"];
  /** A quote line's period when the timing is still open. Not allowed on invoices. */
  static readonly TO_BE_AGREED = "To be agreed";
  static readonly LAYOUTS: Readonly<Record<DocumentLayout, string>> = { standard: "Standard", consultancy: "Consultancy" };
  static readonly SECTIONS: Readonly<Record<keyof ConsultancySections, string>> = {
    scope: "Scope",
    deliverables: "Deliverables",
    expenses: "Expenses",
    assumptions: "Assumptions",
  };
  static readonly LIMITS = {
    name: 120,
    email: 254,
    items: 30,
    description: 200,
    period: 60,
    maxQuantity: 1000,
    /** 10 million in major units: well inside a Postgres integer. */
    maxMinor: 1_000_000_000,
    trn: 30,
    phone: 40,
    address: 500,
    clientCourses: 20,
    planNotes: 500,
    bank: { bankName: 120, accountTitle: 120, accountNumber: 40, iban: 40, branch: 200, swift: 20 },
    longText: 2000,
    topic: 120,
    location: 500,
    note: 1000,
    duration: [5, 480],
  } as const;

  private static readonly EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
  private static readonly BOOKING_UID = /^[A-Za-z0-9_-]{1,100}$/;
  private static readonly DATE = /^\d{4}-\d{2}-\d{2}$/;
  private static readonly TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
  private static readonly CODE = /^[A-Z0-9][A-Z0-9-]{1,19}$/;
  private static readonly QUANTITY = /^\d+(\.\d{1,2})?$/;
  private static readonly SCHEME = /^[a-z][a-z0-9+.-]*:/i;
  private static readonly UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

  static isBookingUid(value: unknown): value is string {
    return typeof value === "string" && InvoiceContract.BOOKING_UID.test(value);
  }

  static isWebUrl(value: string): boolean {
    return /^https?:\/\/\S+$/i.test(value);
  }

  static isIsoDate(value: unknown): value is string {
    return typeof value === "string" && InvoiceContract.DATE.test(value) && ZonedCalendar.isIsoDate(value);
  }

  static parseInvoice(fields: Record<string, unknown>): Parsed<InvoiceInput, InvoiceFieldErrors> {
    const { LIMITS } = InvoiceContract;
    const text = InvoiceContract.text(fields);
    const errors: InvoiceFieldErrors = {};

    const clientName = text("clientName");
    if (!clientName || clientName.length > LIMITS.name) errors.clientName = `Enter the client's name (up to ${LIMITS.name} characters).`;
    // Optional: a client reached only on WhatsApp has none.
    const clientEmail = text("clientEmail").toLowerCase();
    if (clientEmail && (!InvoiceContract.EMAIL.test(clientEmail) || clientEmail.length > LIMITS.email)) errors.clientEmail = "Enter a valid email address, or leave it empty.";
    const clientPhone = text("clientPhone");
    if (clientPhone.length > LIMITS.phone) errors.clientPhone = `Up to ${LIMITS.phone} characters.`;
    const clientAddress = text("clientAddress");
    if (clientAddress.length > LIMITS.address) errors.clientAddress = `Up to ${LIMITS.address} characters.`;
    const clientId = text("clientId");
    if (clientId && !InvoiceContract.UUID.test(clientId)) errors.clientId = "Invalid client.";
    const bankAccountId = text("bankAccountId");
    if (bankAccountId && !InvoiceContract.UUID.test(bankAccountId)) errors.bankAccountId = "Invalid bank account.";

    const currency = text("currency") as Currency;
    if (!InvoiceContract.CURRENCIES.includes(currency)) errors.currency = "Choose a currency.";

    const docType = (text("docType") || "invoice") as DocumentType;
    if (!InvoiceContract.DOC_TYPES.includes(docType)) errors.docType = "Unknown document type.";
    const items = InvoiceContract.items(text("items"), docType);
    if (typeof items === "string") errors.items = items;

    const discount = text("discount") === "" ? 0 : InvoiceMath.parseMajor(text("discount"));
    const taxRateBp = InvoiceContract.taxRate(text("taxRate"));
    if (taxRateBp === null) errors.taxRateBp = "Enter a tax rate between 0 and 100, or leave it empty.";

    const subtotal = typeof items === "string" ? 0 : items.reduce((sum, item) => sum + item.amountMinor, 0);
    if (discount === null || (typeof items !== "string" && discount > subtotal)) {
      errors.discountMinor = "Enter a discount no larger than the subtotal, or leave it empty.";
    } else if (typeof items !== "string" && taxRateBp !== null) {
      const { totalMinor } = InvoiceMath.totals(items.map((item) => item.amountMinor), discount, taxRateBp);
      if (totalMinor > LIMITS.maxMinor) errors.items = "The total is too large.";
    }

    const trn = text("trn");
    if (trn.length > LIMITS.trn) errors.trn = `Up to ${LIMITS.trn} characters.`;
    const dueDate = text("dueDate");
    if (!InvoiceContract.isIsoDate(dueDate)) errors.dueDate = "Choose a due date.";
    const notes = text("notes");
    if (notes.length > LIMITS.longText) errors.notes = `Up to ${LIMITS.longText} characters.`;
    const paymentInstructions = text("paymentInstructions");
    if (paymentInstructions.length > LIMITS.longText) errors.paymentInstructions = `Up to ${LIMITS.longText} characters.`;

    const bookingUid = text("bookingUid");
    if (bookingUid && !InvoiceContract.isBookingUid(bookingUid)) errors.bookingUid = "Invalid booking reference.";

    const relatedId = text("relatedId");
    if (relatedId && !InvoiceContract.UUID.test(relatedId)) errors.relatedId = "Invalid linked document.";
    const paymentTerms = (text("paymentTerms") || "net7") as PaymentTerms;
    if (!Object.hasOwn(InvoiceContract.PAYMENT_TERMS, paymentTerms)) errors.paymentTerms = "Choose payment terms.";
    else if (paymentTerms === "date" && docType === "quote") errors.paymentTerms = "A quote proposes terms in days; its date is the valid-until date.";
    const termsDays = paymentTerms === "custom" ? Number(text("termsDays")) : null;
    if (termsDays !== null && !(/^\d{1,3}$/.test(text("termsDays")) && termsDays <= 365)) errors.paymentTerms = "Enter the days to pay, 0 to 365.";
    const paymentLink = text("paymentLink");
    if (paymentLink && (!/^https:\/\/\S+$/i.test(paymentLink) || paymentLink.length > 500)) errors.paymentLink = "Paste a full https:// link, or leave it empty.";
    const layout = (text("layout") || "standard") as DocumentLayout;
    if (!Object.hasOwn(InvoiceContract.LAYOUTS, layout)) errors.layout = "Choose a layout.";
    const sections = Object.fromEntries(Object.keys(InvoiceContract.SECTIONS).map((key) => [key, text(`section.${key}`)])) as unknown as ConsultancySections;
    if (Object.values(sections).some((value) => value.length > LIMITS.longText)) errors.sections = `Each section up to ${LIMITS.longText} characters.`;
    if (typeof items !== "string" && layout !== "consultancy" && items.some((item) => item.unit === "milestone")) {
      errors.items = "Milestones belong to the consultancy layout: switch the layout, or bill the line another way.";
    }

    const agreement = typeof items === "string" ? null : InvoiceContract.parseQuoteAgreement(fields, docType, items);
    if (typeof agreement === "string") errors.agreement = agreement;

    if (Object.keys(errors).length > 0 || typeof items === "string" || discount === null || taxRateBp === null || typeof agreement === "string") {
      return { ok: false, errors };
    }
    return {
      ok: true,
      input: {
        docType,
        relatedId: relatedId || null,
        bookingUid: bookingUid || null,
        clientId: clientId || null,
        clientName,
        clientEmail,
        clientPhone,
        clientAddress,
        currency,
        items,
        discountMinor: discount,
        taxRateBp,
        trn,
        dueDate,
        notes,
        paymentInstructions,
        bankAccountId: bankAccountId || null,
        paymentTerms,
        termsDays,
        paymentLink,
        layout,
        sections: layout === "consultancy" ? sections : { scope: "", deliverables: "", expenses: "", assumptions: "" },
        recurring: fields.recurring === "on",
        agreement: agreement ?? null,
      },
    };
  }

  /**
   * A quote's agreement block ("This quote is an agreement"): start, optional end
   * (e.g. the exam), optional hours a month (monthly lines only). Null when unticked.
   */
  static parseQuoteAgreement(fields: Record<string, unknown>, docType: DocumentType, items: readonly InvoiceItem[]): QuoteAgreement | null | string {
    if (docType !== "quote" || fields.isAgreement !== "on") return null;
    const text = InvoiceContract.text(fields);
    const startsOn = text("agreementStartsOn");
    if (!InvoiceContract.isIsoDate(startsOn)) return "Agreement: choose the start date.";
    const endsOn = text("agreementEndsOn");
    if (endsOn && (!InvoiceContract.isIsoDate(endsOn) || endsOn < startsOn)) return "Agreement: the end date is on or after the start, or empty.";
    const raw = text("agreementHours").replace(",", ".");
    const hoursPerMonth = raw ? Number(raw) : null;
    if (raw && (!/^\d+(\.\d{1,2})?$/.test(raw) || !hoursPerMonth || hoursPerMonth > 300)) return "Agreement: hours a month above 0, up to 300.";
    if (hoursPerMonth !== null && !items.some((i) => i.unit === "month")) return "Agreement: hours a month need a monthly line.";
    return { startsOn, endsOn: endsOn || null, hoursPerMonth };
  }

  /**
   * Invoice lines for a client's courses on their payment plan: one per course, at the plan fee.
   * The fee belongs to the plan's basis, so without a basis no price is filled in (0 = left empty, never a zero price).
   */
  static planItems(client: Pick<Client, "courses" | "planUnit" | "planFeeMinor">): InvoiceItem[] {
    const unitMinor = client.planUnit ? (client.planFeeMinor ?? 0) : 0;
    return client.courses.map((description) => ({
      description,
      unit: client.planUnit ?? "hour",
      quantity: 1,
      unitMinor,
      amountMinor: unitMinor,
    }));
  }

  /** "AED 1,500.00 · Monthly", or "" when no plan is set. */
  static planSummary(client: Pick<Client, "planUnit" | "planFeeMinor" | "planCurrency">): string {
    return [
      client.planFeeMinor !== null ? InvoiceMath.money(client.planFeeMinor, client.planCurrency) : "",
      client.planUnit ? InvoiceContract.UNITS[client.planUnit] : "",
    ]
      .filter(Boolean)
      .join(" · ");
  }

  static parseClient(fields: Record<string, unknown>): Parsed<ClientInput, ClientFieldErrors> {
    const { LIMITS } = InvoiceContract;
    const text = InvoiceContract.text(fields);
    const errors: ClientFieldErrors = {};
    const name = text("name");
    if (!name || name.length > LIMITS.name) errors.name = `Enter the client's name (up to ${LIMITS.name} characters).`;
    const email = text("email").toLowerCase();
    if (email && (!InvoiceContract.EMAIL.test(email) || email.length > LIMITS.email)) errors.email = "Enter a valid email address, or leave it empty.";
    const phone = text("phone");
    if (phone.length > LIMITS.phone) errors.phone = `Up to ${LIMITS.phone} characters.`;
    const address = text("address");
    if (address.length > LIMITS.address) errors.address = `Up to ${LIMITS.address} characters.`;

    // Checkboxes: the action passes formData.getAll("courses") as an array.
    const rawCourses = Array.isArray(fields.courses) ? fields.courses : [];
    const courses = [...new Set(rawCourses.filter((c): c is string => typeof c === "string").map((c) => c.trim()).filter(Boolean))];
    if (courses.length > LIMITS.clientCourses || courses.some((c) => c.length > LIMITS.description)) errors.courses = `Up to ${LIMITS.clientCourses} courses.`;

    const unit = text("planUnit");
    const planUnit = unit === "" ? null : (unit as ItemUnit);
    if (planUnit !== null && !Object.hasOwn(InvoiceContract.UNITS, planUnit)) errors.planUnit = "Choose how the client is billed.";
    const fee = text("planFee");
    const planFeeMinor = fee === "" ? null : InvoiceMath.parseMajor(fee);
    if (fee !== "" && (planFeeMinor === null || planFeeMinor > LIMITS.maxMinor)) errors.planFeeMinor = "Enter a fee, e.g. 1500 or 1500.50, or leave it empty.";
    const planCurrency = text("planCurrency") as Currency;
    if (!InvoiceContract.CURRENCIES.includes(planCurrency)) errors.planCurrency = "Choose a currency.";
    const planNotes = text("planNotes");
    if (planNotes.length > LIMITS.planNotes) errors.planNotes = `Up to ${LIMITS.planNotes} characters.`;
    const terms = InvoiceContract.agreedTerms(text("paymentTerms"), text("termsDays"));
    if (typeof terms === "string") errors.paymentTerms = terms;

    if (Object.keys(errors).length > 0 || typeof terms === "string") return { ok: false, errors };
    return { ok: true, input: { name, email, phone, address, courses, planUnit, planFeeMinor, planCurrency, planNotes, paymentTerms: terms.terms, termsDays: terms.days } };
  }

  /** An agreement from the client page's form, or the field errors. */
  static parseAgreement(fields: Record<string, unknown>): Parsed<AgreementInput, AgreementFieldErrors> {
    const text = InvoiceContract.text(fields);
    const errors: AgreementFieldErrors = {};
    const serviceId = text("serviceId");
    if (!InvoiceContract.UUID.test(serviceId)) errors.serviceId = "Choose a service.";
    const unit = text("unit") as ItemUnit;
    if (!Object.hasOwn(InvoiceContract.UNITS, unit)) errors.unit = "Choose how it is billed.";
    const currency = text("currency") as Currency;
    if (!InvoiceContract.CURRENCIES.includes(currency)) errors.currency = "Choose a currency.";
    // A missing price is not a zero price.
    const rateMinor = InvoiceMath.parseMajor(text("rate"));
    if (!rateMinor || rateMinor > InvoiceContract.LIMITS.maxMinor) errors.rateMinor = "Enter the agreed rate or fee, above 0.";
    const startsOn = text("startsOn");
    if (!InvoiceContract.isIsoDate(startsOn)) errors.startsOn = "Choose the start date.";
    const endsOn = text("endsOn");
    if (endsOn && (!InvoiceContract.isIsoDate(endsOn) || endsOn < startsOn)) errors.endsOn = "On or after the start, or empty.";
    const terms = InvoiceContract.agreedTerms(text("paymentTerms"), text("termsDays"));
    if (typeof terms === "string") errors.paymentTerms = terms;
    const schedule = text("schedule");
    if (schedule.length > 200) errors.schedule = "Up to 200 characters.";
    const scope = text("scope");
    if (scope.length > 500) errors.scope = "Up to 500 characters.";
    // Hours included a month: monthly agreements only; empty = no limit.
    const hoursRaw = text("hoursPerMonth").replace(",", ".");
    const hoursPerMonth = hoursRaw ? Number(hoursRaw) : null;
    if (hoursRaw && (!/^\d+(\.\d{1,2})?$/.test(hoursRaw) || !hoursPerMonth || hoursPerMonth > 300)) errors.hoursPerMonth = "Hours a month: above 0, up to 300.";
    else if (hoursPerMonth !== null && unit !== "month") errors.hoursPerMonth = "Hours included a month only apply to monthly agreements.";
    if (Object.keys(errors).length > 0 || typeof terms === "string" || !rateMinor) return { ok: false, errors };
    return {
      ok: true,
      input: { serviceId, unit, currency, rateMinor, startsOn, endsOn: endsOn || null, paymentTerms: terms.terms, termsDays: terms.days, schedule, scope, hoursPerMonth },
    };
  }

  /**
   * A quote acceptance recorded by hand. `acceptedAt` is a wall-clock
   * date-time in Dubai. The evidence link must be https and is stored, never fetched.
   */
  static parseAcceptance(fields: Record<string, unknown>, now = new Date()): Parsed<QuoteAcceptanceInput, AcceptanceFieldErrors> {
    const text = InvoiceContract.text(fields);
    const errors: AcceptanceFieldErrors = {};
    const [date, time] = text("acceptedAt").split("T");
    const acceptedAt = InvoiceContract.isIsoDate(date) && InvoiceContract.TIME.test(time ?? "") ? InvoiceContract.zonedInstant(date, time, InvoiceContract.DEFAULT_TIME_ZONE) : null;
    if (!acceptedAt || acceptedAt > now) errors.acceptedAt = "Enter when the client accepted (not in the future).";
    const approver = text("approver");
    if (!approver || approver.length > InvoiceContract.LIMITS.name) errors.approver = "Who accepted it (name or contact).";
    const method = text("method") as ApprovalMethod;
    if (!Object.hasOwn(InvoiceContract.APPROVAL_METHODS, method)) errors.method = "Choose how it was accepted.";
    const notes = text("notes");
    if (notes.length > 1000) errors.notes = "Up to 1000 characters.";
    const evidenceUrl = text("evidenceUrl");
    if (evidenceUrl && (!/^https:\/\/[^\s]+$/i.test(evidenceUrl) || evidenceUrl.length > 500)) errors.evidenceUrl = "Paste a full https:// link, or leave it empty.";
    if (Object.keys(errors).length > 0 || !acceptedAt) return { ok: false, errors };
    return { ok: true, input: { acceptedAt, approver, method, notes, evidenceUrl: evidenceUrl || null } };
  }

  /**
   * Terms a new document starts with: an agreement's, else the client's, else
   * the business default. The document can still override them.
   */
  static resolveTerms(
    agreement: Pick<AgreementInput, "paymentTerms" | "termsDays"> | null,
    client: Pick<ClientInput, "paymentTerms" | "termsDays"> | null,
    fallback: TermsChoice,
  ): TermsChoice {
    if (agreement?.paymentTerms) return { terms: agreement.paymentTerms, days: agreement.termsDays };
    if (client?.paymentTerms) return { terms: client.paymentTerms, days: client.termsDays };
    return fallback;
  }

  /** Optional agreed terms (no fixed date): "" = none; custom needs its days. */
  private static agreedTerms(terms: string, days: string): { terms: AgreementInput["paymentTerms"]; days: number | null } | string {
    if (terms === "") return { terms: null, days: null };
    if (terms === "date" || !InvoiceContract.OFFERED_TERMS.includes(terms as PaymentTerms)) return "Choose day-count terms, or none.";
    if (terms !== "custom") return { terms: terms as AgreementInput["paymentTerms"], days: null };
    return /^\d{1,3}$/.test(days) && Number(days) <= 365 ? { terms: "custom", days: Number(days) } : "Enter the days to pay, 0 to 365.";
  }

  static parseBank(fields: Record<string, unknown>): Parsed<BankDetails, BankFieldErrors> {
    const limits = InvoiceContract.LIMITS.bank;
    const text = InvoiceContract.text(fields);
    const errors: BankFieldErrors = {};
    const input = {} as BankDetails;
    for (const key of Object.keys(limits) as (keyof BankDetails)[]) {
      // IBAN and SWIFT are printed grouped as typed, but upper-cased.
      input[key] = key === "iban" || key === "swift" ? text(key).toUpperCase() : text(key);
      if (input[key].length > limits[key]) errors[key] = `Up to ${limits[key]} characters.`;
    }
    if (!input.bankName) errors.bankName = "Enter the bank name.";
    if (!input.accountNumber && !input.iban) errors.accountNumber = "Enter an account number or an IBAN.";
    if (Object.keys(errors).length > 0) return { ok: false, errors };
    return { ok: true, input };
  }

  static parseConfirmation(fields: Record<string, unknown>): Parsed<ConfirmationInput, ConfirmationFieldErrors> {
    const { LIMITS } = InvoiceContract;
    const text = InvoiceContract.text(fields);
    const errors: ConfirmationFieldErrors = {};

    const clientName = text("clientName");
    if (!clientName || clientName.length > LIMITS.name) errors.clientName = `Enter the client's name (up to ${LIMITS.name} characters).`;
    const clientEmail = text("clientEmail").toLowerCase();
    if (!InvoiceContract.EMAIL.test(clientEmail) || clientEmail.length > LIMITS.email) errors.clientEmail = "Enter a valid email address.";

    const clientTimeZone = text("clientTimeZone");
    if (!ZonedCalendar.isValidTimeZone(clientTimeZone)) errors.clientTimeZone = "Choose the client's timezone.";
    const date = text("date");
    if (!InvoiceContract.isIsoDate(date)) errors.date = "Choose the session date.";
    const time = text("time");
    if (!InvoiceContract.TIME.test(time)) errors.time = "Enter the start time (HH:MM).";

    const durationMinutes = Number(text("durationMinutes"));
    const [minDuration, maxDuration] = LIMITS.duration;
    if (!Number.isInteger(durationMinutes) || durationMinutes < minDuration || durationMinutes > maxDuration) {
      errors.durationMinutes = `Between ${minDuration} and ${maxDuration} minutes.`;
    }

    const topic = text("topic");
    if (!topic || topic.length > LIMITS.topic) errors.topic = `Enter the topic (up to ${LIMITS.topic} characters).`;
    const location = text("location");
    if (location.length > LIMITS.location) errors.location = `Up to ${LIMITS.location} characters.`;
    else if (InvoiceContract.SCHEME.test(location) && !InvoiceContract.isWebUrl(location)) {
      errors.location = "Links must start with http:// or https://.";
    }
    const note = text("note");
    if (note.length > LIMITS.note) errors.note = `Up to ${LIMITS.note} characters.`;

    const bookingUid = text("bookingUid");
    if (bookingUid && !InvoiceContract.isBookingUid(bookingUid)) errors.bookingUid = "Invalid booking reference.";

    if (Object.keys(errors).length > 0) return { ok: false, errors };
    return {
      ok: true,
      input: {
        bookingUid: bookingUid || null,
        clientName,
        clientEmail,
        start: InvoiceContract.zonedInstant(date, time, clientTimeZone).toISOString(),
        durationMinutes,
        clientTimeZone,
        topic,
        location,
        note,
      },
    };
  }

  /** The instant a wall-clock date and time in `timeZone` refers to (DST-aware, Intl only). */
  static zonedInstant(date: string, time: string, timeZone: string): Date {
    const [year, month, day] = date.split("-").map(Number);
    const [hour, minute] = time.split(":").map(Number);
    const wall = Date.UTC(year, month - 1, day, hour, minute);
    // The offset at the guessed instant may differ across a DST change: check twice.
    const first = wall - InvoiceContract.offsetMs(wall, timeZone);
    return new Date(wall - InvoiceContract.offsetMs(first, timeZone));
  }

  /** How far `timeZone`'s wall clock is ahead of UTC at `instant`. */
  private static offsetMs(instant: number, timeZone: string): number {
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone,
      hourCycle: "h23",
      year: "numeric",
      month: "numeric",
      day: "numeric",
      hour: "numeric",
      minute: "numeric",
      second: "numeric",
    }).formatToParts(new Date(instant));
    const get = (type: string) => Number(parts.find((p) => p.type === type)?.value);
    const wall = Date.UTC(get("year"), get("month") - 1, get("day"), get("hour"), get("minute"), get("second"));
    return wall - Math.floor(instant / 1000) * 1000;
  }

  /** A payment from the admin form: amount (major units), the day it arrived, method, reference and an optional note. */
  static parsePayment(fields: Record<string, unknown>): PaymentInput | string {
    const text = InvoiceContract.text(fields);
    const amountMinor = InvoiceMath.parseMajor(text("amount"));
    if (!amountMinor) return "Enter the amount received, e.g. 1500.";
    const paidOn = text("paidOn");
    if (!InvoiceContract.isIsoDate(paidOn)) return "Choose the date the payment arrived.";
    const method = (text("method") || "bank") as PaymentMethod;
    if (!Object.hasOwn(InvoiceContract.PAYMENT_METHODS, method)) return "Choose how it was paid.";
    const reference = text("reference");
    if (reference.length > 80) return "Keep the reference under 80 characters.";
    const note = text("note");
    if (note.length > 80) return "Keep the note under 80 characters.";
    const submissionKey = text("submissionKey");
    if (submissionKey && !InvoiceContract.UUID.test(submissionKey)) return "The form is out of date: reload the page.";
    return { amountMinor, paidOn, note, method, reference, submissionKey: submissionKey || null };
  }

  /**
   * A Quick Receipt: one session paid on the spot. Becomes a one-line receipt
   * document plus its payment; no invoice.
   */
  static parseQuickReceipt(fields: Record<string, unknown>): Parsed<QuickReceiptInput, Partial<Record<string, string>>> {
    const text = InvoiceContract.text(fields);
    const { LIMITS } = InvoiceContract;
    const errors: Partial<Record<string, string>> = {};
    const clientName = text("clientName");
    if (!clientName || clientName.length > LIMITS.name) errors.clientName = `Enter the client's name (up to ${LIMITS.name} characters).`;
    const clientEmail = text("clientEmail").toLowerCase();
    if (clientEmail && (!InvoiceContract.EMAIL.test(clientEmail) || clientEmail.length > LIMITS.email)) errors.clientEmail = "Enter a valid email address, or leave it empty.";
    const clientPhone = text("clientPhone");
    if (clientPhone.length > LIMITS.phone) errors.clientPhone = `Up to ${LIMITS.phone} characters.`;
    const clientId = text("clientId");
    if (clientId && !InvoiceContract.UUID.test(clientId)) errors.clientId = "Invalid client.";
    const service = text("service");
    if (!service || service.length > LIMITS.description) errors.service = `Describe the service (up to ${LIMITS.description} characters).`;
    const currency = text("currency") as Currency;
    if (!InvoiceContract.CURRENCIES.includes(currency)) errors.currency = "Choose a currency.";
    const payment = InvoiceContract.parsePayment(fields);
    if (typeof payment === "string") errors.payment = payment;
    else if (payment.amountMinor > LIMITS.maxMinor) errors.payment = "The amount is too large.";
    if (Object.keys(errors).length > 0 || typeof payment === "string") return { ok: false, errors };
    return { ok: true, input: { client: { clientId: clientId || null, clientName, clientEmail, clientPhone }, currency, service, payment } };
  }

  /** Days from issue to due, or null for "date" terms (the typed date stands). */
  static termDays(terms: PaymentTerms, termsDays: number | null = null): number | null {
    if (terms === "date") return null;
    return terms === "custom" ? (termsDays ?? 0) : InvoiceContract.TERM_DAYS[terms];
  }

  /** The due date day-count terms imply, counted from the issue date `from` (YYYY-MM-DD). "date" terms return `from`. */
  static dueDate(terms: PaymentTerms, from: string, termsDays: number | null = null): string {
    return ZonedCalendar.addDays(from, InvoiceContract.termDays(terms, termsDays) ?? 0);
  }

  /** How the terms print: "Net 7 days", custom counts as "Net 21 days", 0 days as "Due on receipt". */
  static termsLabel(terms: PaymentTerms, termsDays: number | null): string {
    if (terms !== "custom") return InvoiceContract.PAYMENT_TERMS[terms];
    return termsDays ? `Net ${termsDays} day${termsDays === 1 ? "" : "s"}` : InvoiceContract.PAYMENT_TERMS.on_receipt;
  }

  private static text(fields: Record<string, unknown>) {
    return (name: string) => (typeof fields[name] === "string" ? (fields[name] as string).trim() : "");
  }

  /** "5" -> 500 bp; "" -> 0; invalid -> null. */
  private static taxRate(raw: string): number | null {
    if (raw === "") return 0;
    if (!/^\d{1,3}(\.\d{1,2})?$/.test(raw)) return null;
    const bp = Math.round(Number(raw) * 100);
    return bp <= 10_000 ? bp : null;
  }

  /**
   * Whether a line's period is well formed: a month, a day, a range "from/to"
   * (to not before from), or text. Returns an error message, or null.
   */
  static periodProblem(period: string, docType: DocumentType): string | null {
    const range = /^(\d{4}-\d{2}-\d{2})\/(\d{4}-\d{2}-\d{2})$/.exec(period);
    if (range) return InvoiceContract.isIsoDate(range[1]) && InvoiceContract.isIsoDate(range[2]) && range[1] <= range[2] ? null : "the period must end on or after it starts.";
    if (/^\d{4}-\d{2}$/.test(period)) return InvoiceContract.isIsoDate(`${period}-01`) ? null : "choose a valid month.";
    if (/^\d{4}-\d{2}-\d{2}$/.test(period)) return InvoiceContract.isIsoDate(period) ? null : "choose a valid date.";
    // An invoice states what it bills for: never "to be agreed", and never left out.
    if (docType === "invoice" && (!period || period.toLowerCase() === InvoiceContract.TO_BE_AGREED.toLowerCase())) return "confirm the service period (month, date or dates).";
    return null;
  }

  /** Items from the hidden JSON field, or an error message. Catalogue links are checked again server-side. */
  private static items(raw: string, docType: DocumentType): InvoiceItem[] | string {
    const { LIMITS } = InvoiceContract;
    let drafts: unknown;
    try {
      drafts = JSON.parse(raw || "[]");
    } catch {
      return "Line items could not be read.";
    }
    if (!Array.isArray(drafts) || drafts.length === 0) return "Add at least one line item.";
    if (drafts.length > LIMITS.items) return `Up to ${LIMITS.items} line items.`;

    const items: InvoiceItem[] = [];
    for (const [index, draft] of drafts.entries()) {
      const row = `Line ${index + 1}: `;
      const d = (draft ?? {}) as Partial<Record<keyof DraftItem, unknown>>;
      const description = typeof d.description === "string" ? d.description.trim() : "";
      if (!description || description.length > LIMITS.description) return `${row}choose a course or enter a description (up to ${LIMITS.description} characters).`;
      const detail = typeof d.detail === "string" ? d.detail.trim() : "";
      if (detail.length > LIMITS.description) return `${row}details up to ${LIMITS.description} characters.`;
      const period = typeof d.period === "string" ? d.period.trim() : "";
      if (period.length > LIMITS.period) return `${row}period up to ${LIMITS.period} characters.`;
      const periodProblem = InvoiceContract.periodProblem(period, docType);
      if (periodProblem) return `${row}${periodProblem}`;
      const unit = d.unit as ItemUnit;
      if (typeof unit !== "string" || !Object.hasOwn(InvoiceContract.UNITS, unit)) return `${row}choose how the line is billed.`;
      const quantityText = typeof d.quantity === "string" ? d.quantity.trim() : "";
      const quantity = Number(quantityText);
      if (!InvoiceContract.QUANTITY.test(quantityText) || quantity <= 0 || quantity > LIMITS.maxQuantity) {
        return `${row}quantity must be a number above 0 (up to 2 decimals).`;
      }
      if (InvoiceContract.FIXED_UNITS.includes(unit) && quantity !== 1) return `${row}a ${InvoiceContract.UNITS[unit].toLowerCase()} is billed once: quantity 1.`;
      // Empty is a missing price, not zero: it must be typed (0 is allowed only when typed).
      const unitMinor = typeof d.unitPrice === "string" ? InvoiceMath.parseMajor(d.unitPrice) : null;
      if (unitMinor === null || unitMinor > LIMITS.maxMinor) return `${row}enter a unit price, e.g. 450 or 450.50.`;
      const serviceId = typeof d.serviceId === "string" && InvoiceContract.UUID.test(d.serviceId) ? d.serviceId : undefined;
      if (d.serviceId && !serviceId) return `${row}unknown service.`;
      const pricingSource = (typeof d.pricingSource === "string" && Object.hasOwn(InvoiceContract.PRICING_SOURCES, d.pricingSource) ? d.pricingSource : "manual") as PricingSource;
      const agreementId = typeof d.agreementId === "string" && InvoiceContract.UUID.test(d.agreementId) ? d.agreementId : undefined;
      if (pricingSource === "agreement" && !agreementId) return `${row}unknown agreement.`;
      const sourceLine = Number.isInteger(d.sourceLine) && (d.sourceLine as number) >= 0 && (d.sourceLine as number) < LIMITS.items ? (d.sourceLine as number) : undefined;
      items.push({
        description,
        ...(detail && { detail }),
        ...(period && { period }),
        unit,
        quantity,
        unitMinor,
        amountMinor: InvoiceMath.lineAmount(quantity, unitMinor),
        ...(serviceId && { serviceId }),
        pricingSource,
        ...(pricingSource === "agreement" && { agreementId }),
        ...(sourceLine !== undefined && { sourceLine }),
      });
    }
    return items;
  }
}
