"use server";

import { redirect } from "next/navigation";

import { BooksSync } from "@/domains/accounting/server/BooksSync";
import { AdminAuth } from "@/domains/admin/server/AdminAuth";
import { ZonedCalendar } from "@/domains/booking/services/ZonedCalendar";
import { ClientRepository } from "@/domains/invoices/server/ClientRepository";
import { InvoiceRepository, type PaymentRecord } from "@/domains/invoices/server/InvoiceRepository";
import { PaymentReceipt } from "@/domains/invoices/server/PaymentReceipt";
import { InvoiceContract } from "@/domains/invoices/services/InvoiceContract";
import { SettingsRepository } from "@/domains/settings/server/SettingsRepository";

function back(clientId: string, notice: string, reason?: string): never {
  redirect(`/admin/clients/${clientId}?notice=${notice}${reason ? `&reason=${encodeURIComponent(reason.slice(0, 200))}` : ""}#account`);
}

/**
 * Money received from a student, on their account rather than against one invoice: it clears what they owe, oldest first, and anything over is kept as
 * their credit for the next lectures. Posts to the books straight away and issues the receipt. Owner only.
 */
export async function receivePayment(formData: FormData): Promise<void> {
  await AdminAuth.requireOwner();
  const clientId = String(formData.get("clientId") ?? "");
  const invoices = InvoiceRepository.fromEnv();
  const clients = ClientRepository.fromEnv();
  if (!invoices || !clients) throw new Error("DATABASE_URL is not configured");
  const client = await clients.byId(clientId);
  if (!client) redirect("/admin/clients");
  const parsed = InvoiceContract.parsePayment(Object.fromEntries(formData));
  if (typeof parsed === "string") back(clientId, "payment-refused", parsed);
  if (parsed.method === "card") back(clientId, "payment-refused", "Choose bank transfer or cash.");
  if (parsed.paidOn > new ZonedCalendar(InvoiceContract.DEFAULT_TIME_ZONE).today()) back(clientId, "payment-refused", "That date is in the future.");
  const currency = "AED" as const;
  const payment: PaymentRecord = { ...parsed, proofUrl: null };
  const paymentId = await invoices.addOnAccountPayment(clientId, currency, payment);
  // The same form sent twice: nothing more is recorded.
  if (!paymentId) back(clientId, "payment-duplicate");
  const settings = await SettingsRepository.load();
  const receiptId = await PaymentReceipt.issueOnAccount(
    invoices,
    client,
    currency,
    paymentId,
    payment.amountMinor,
    payment.paidOn,
    InvoiceContract.PAYMENT_METHODS[payment.method].toLowerCase(),
    settings,
  );
  await BooksSync.journal();
  redirect(`/admin/invoices/${receiptId}?notice=payment`);
}
