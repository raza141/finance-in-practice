"use server";

import { redirect } from "next/navigation";

import { Database } from "@/core/db/Database";
import { AdminAuth } from "@/domains/admin/server/AdminAuth";
import { BooksSync } from "@/domains/accounting/server/BooksSync";
import { ZonedCalendar } from "@/domains/booking/services/ZonedCalendar";
import { BankAccountRepository } from "@/domains/invoices/server/BankAccountRepository";
import { ClientRepository } from "@/domains/invoices/server/ClientRepository";
import { InvoiceRepository, type PaymentRecord } from "@/domains/invoices/server/InvoiceRepository";
import { PaymentReceipt } from "@/domains/invoices/server/PaymentReceipt";
import { InvoiceContract } from "@/domains/invoices/services/InvoiceContract";
import type { InvoiceInput } from "@/domains/invoices/types";
import { SettingsRepository } from "@/domains/settings/server/SettingsRepository";

import { LectureRepository } from "../server/LectureRepository";
import { ProformaBuilder } from "../services/ProformaBuilder";

/** Proforma invoices: Bill now, paying one (it becomes the invoice and its receipt), and voiding one. Owner only; each action re-checks the session. */

const NO_SECTIONS = { scope: "", deliverables: "", expenses: "", assumptions: "" };
const PAGE = "/admin/lectures";
const withReason = (path: string, notice: string, reason?: string) =>
  `${path}?notice=${notice}${reason ? `&reason=${encodeURIComponent(reason.slice(0, 200))}` : ""}`;

async function ctx() {
  const admin = await AdminAuth.requireOwner();
  const invoices = InvoiceRepository.fromEnv();
  const lectures = LectureRepository.fromEnv();
  const clients = ClientRepository.fromEnv();
  if (!invoices || !lectures || !clients) throw new Error("DATABASE_URL is not configured");
  return { invoices, lectures, clients, actor: admin.name || admin.email };
}

/** Bill now: the ticked lectures of one student become one issued proforma, and are locked to it. */
export async function createProforma(formData: FormData): Promise<void> {
  await billLectures(formData, "proforma");
}

/**
 * The ticked lectures of one student become one issued invoice straight away (no proforma first). Their revenue and receivable were booked the day each was
 * taught, so the invoice posts nothing: it is only the formal request for the money. The lectures are locked to it, so they can't be invoiced twice.
 */
export async function createInvoiceFromLectures(formData: FormData): Promise<void> {
  await billLectures(formData, "invoice");
}

async function billLectures(formData: FormData, docType: "proforma" | "invoice"): Promise<void> {
  const { invoices, lectures, clients, actor } = await ctx();
  const clientId = String(formData.get("clientId"));
  const ids = [...new Set(formData.getAll("lecture").map(String))];
  const chosen = await lectures.byIds(clientId, ids);
  if (chosen.length !== ids.length) redirect(withReason(PAGE, "rate-refused", "Some of those lectures can't be found."));
  const built = ProformaBuilder.items(chosen);
  if (typeof built === "string") redirect(withReason(PAGE, "rate-refused", built));
  const client = await clients.byId(clientId);
  if (!client) redirect(withReason(PAGE, "rate-refused", "That student can't be found."));

  const settings = await SettingsRepository.load();
  const banks = await BankAccountRepository.fromEnv()?.all();
  const bank = banks?.[0] ?? null; // default first
  const today = new ZonedCalendar(InvoiceContract.DEFAULT_TIME_ZONE).today();
  const input: InvoiceInput = {
    agreement: null,
    docType,
    relatedId: null,
    bookingUid: null,
    clientId,
    clientName: client.name,
    clientEmail: client.email,
    clientPhone: client.phone,
    clientAddress: client.address,
    currency: built.currency,
    items: built.items,
    discountMinor: 0,
    taxRateBp: 0,
    trn: "",
    dueDate: ZonedCalendar.addDays(today, 7),
    notes: settings.documents[docType].notes,
    paymentInstructions: "",
    bankAccountId: bank?.id ?? null,
    paymentTerms: "net7",
    termsDays: null,
    paymentLink: "",
    layout: "standard",
    sections: NO_SECTIONS,
    recurring: false,
  };
  const id = await invoices.createDraft(input, bank ? BankAccountRepository.details(bank) : null, actor);
  const claimed = await lectures.claim(clientId, ids, id, actor, docType === "invoice" ? "invoiced" : "on_proforma");
  if (claimed.length !== ids.length || !(await invoices.issue(id, settings.prefixes[docType], actor, 7))) {
    // Someone else billed one of them meanwhile: let everything go and start again.
    await lectures.release(id, actor, docType === "invoice" ? "invoiced" : "on_proforma");
    await invoices.deleteDraft(id);
    redirect(withReason(PAGE, "rate-refused", "Those lectures changed while you were billing them. Nothing was billed: try again."));
  }
  redirect(`/admin/invoices/${id}?notice=${docType === "invoice" ? "issued" : "proforma"}`);
}

/**
 * Payment received on a proforma: the invoice is issued from it (one only: a double click finds the first), the payment is recorded on that
 * invoice with its receipt, the lectures move onto the invoice and the proforma is marked paid. Safe to retry at any step.
 */
export async function payProforma(formData: FormData): Promise<void> {
  const { invoices, lectures, actor } = await ctx();
  const id = String(formData.get("id"));
  const path = `/admin/invoices/${id}`;
  const proforma = await invoices.byId(id);
  if (!proforma || proforma.docType !== "proforma" || proforma.status !== "sent")
    redirect(withReason(path, "payment-refused", "This proforma isn't open for payment."));
  const parsed = InvoiceContract.parsePayment(Object.fromEntries(formData));
  if (typeof parsed === "string") redirect(withReason(path, "payment-refused", parsed));
  const recorded = parsed.submissionKey ? await invoices.paymentByKey(parsed.submissionKey) : null;
  if (recorded) redirect(`/admin/invoices/${recorded}?notice=payment-duplicate`);

  const settings = await SettingsRepository.load();
  let invoiceId = await invoices.invoiceFromQuote(id);
  if (!invoiceId) {
    try {
      invoiceId = await invoices.createDraft(
        {
          ...proforma,
          docType: "invoice",
          relatedId: id,
          bookingUid: null,
          paymentTerms: "upfront",
          termsDays: null,
          dueDate: parsed.paidOn,
          notes: settings.documents.invoice.notes,
          agreement: null,
          recurring: false,
        },
        proforma.bank,
        actor,
      );
      await invoices.issue(invoiceId, settings.prefixes.invoice, actor, 0);
    } catch (error) {
      // A double click made the other copy first: use that one.
      if (!Database.isUniqueViolation(error)) throw error;
      invoiceId = await invoices.invoiceFromQuote(id);
      if (!invoiceId) throw error;
    }
  }
  const payment: PaymentRecord = { ...parsed, proofUrl: null };
  const result = await invoices.addPayment(invoiceId, payment, actor);
  if (!result) redirect(withReason(path, "payment-refused", "That payment couldn't be recorded: check it is not more than the proforma total."));
  const invoice = await invoices.byId(invoiceId);
  if (invoice) await PaymentReceipt.issue(invoices, invoice, result.paymentId, payment.amountMinor, payment.paidOn, settings);
  await lectures.markInvoiced(id, invoiceId);
  await invoices.markProformaPaid(id, invoice?.number ?? null, actor);
  await BooksSync.journal();
  redirect(`/admin/invoices/${invoiceId}?notice=${result.settled ? "paid" : "payment"}`);
}

/** An unpaid proforma is cancelled and its lectures go back to unbilled. */
export async function voidProforma(formData: FormData): Promise<void> {
  const { invoices, lectures, actor } = await ctx();
  const id = String(formData.get("id"));
  const proforma = await invoices.byId(id);
  if (!proforma || proforma.docType !== "proforma" || (await invoices.invoiceFromQuote(id)))
    redirect(withReason(`/admin/invoices/${id}`, "payment-refused", "This proforma can't be voided."));
  if (await invoices.void(id, actor)) await lectures.release(id, actor);
  redirect(`/admin/invoices/${id}?notice=voided`);
}
