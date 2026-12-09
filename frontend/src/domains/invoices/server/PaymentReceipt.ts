import "server-only";

import type { BillingSettings } from "@/domains/settings/types";

import type { Invoice } from "../types";
import type { InvoiceRepository } from "./InvoiceRepository";

const SYSTEM = "system";

/** The receipt issued for a payment recorded against an invoice (also used when a proforma is paid). */
export class PaymentReceipt {
  static async issue(
    repo: InvoiceRepository,
    invoice: Invoice,
    paymentId: string,
    amountMinor: number,
    paidOn: string,
    settings: BillingSettings,
  ): Promise<void> {
    const id = await repo.createDraft(
      {
        agreement: null,
        docType: "receipt",
        relatedId: invoice.id,
        bookingUid: null,
        clientId: invoice.clientId,
        clientName: invoice.clientName,
        clientEmail: invoice.clientEmail,
        clientPhone: invoice.clientPhone,
        clientAddress: invoice.clientAddress,
        currency: invoice.currency,
        items: [{ description: `Payment for invoice ${invoice.number ?? ""}`, unit: "fee", quantity: 1, unitMinor: amountMinor, amountMinor }],
        discountMinor: 0,
        taxRateBp: 0,
        trn: "",
        dueDate: paidOn,
        notes: "",
        paymentInstructions: "",
        bankAccountId: null,
        paymentTerms: "upfront",
        termsDays: null,
        paymentLink: "",
        layout: "standard",
        sections: { scope: "", deliverables: "", expenses: "", assumptions: "" },
        recurring: false,
      },
      null,
      SYSTEM,
    );
    await repo.issue(id, settings.prefixes.receipt, SYSTEM);
    await repo.completeReceipt(id, paymentId);
  }
}
