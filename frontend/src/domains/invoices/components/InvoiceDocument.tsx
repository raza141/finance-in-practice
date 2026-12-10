import { ZonedCalendar } from "@/domains/booking/services/ZonedCalendar";
import { SettingsContract } from "@/domains/settings/services/SettingsContract";
import type { BillingSettings } from "@/domains/settings/types";

import { DocumentFormat } from "../services/DocumentFormat";
import { InvoiceContract } from "../services/InvoiceContract";
import { InvoiceEmails } from "../services/InvoiceEmails";
import { InvoiceMath } from "../services/InvoiceMath";
import type { Invoice } from "../types";
import { DocumentFrame, FromBlock, LABEL, ROW_LABEL, TermsBlock, TextBlock, ThankYou } from "./DocumentParts";

const TH = "px-3 py-3 print:py-2 whitespace-nowrap text-xs font-semibold text-slate-900 ";
/** Bank rows whose values are codes, set in mono. */
const CODE_ROWS = new Set(["Account number", "IBAN", "SWIFT / BIC"]);

const THANKS: Record<"invoice" | "quote" | "credit_note" | "proforma", (business: string) => string> = {
  invoice: (business) => `Thank you for choosing ${business}. Questions or your next booking: message us on WhatsApp.`,
  quote: (business) => `Thank you for considering ${business}. Questions: message us on WhatsApp.`,
  credit_note: () => "This credit note reduces the balance of the invoice shown in the details.",
  proforma: (business) => `Thank you for choosing ${business}.`,
};

/**
 * An invoice, quote or credit note as the client sees and prints it, also the
 * admin preview. A consultancy layout adds Scope and Deliverables before the
 * fees, and Expenses and Assumptions after them.
 */
const ordinal = (n: number) => `${n}${n % 10 === 1 && n !== 11 ? "st" : n % 10 === 2 && n !== 12 ? "nd" : n % 10 === 3 && n !== 13 ? "rd" : "th"}`;

/** "Each month runs from the 21st to the 20th of the next month." from the agreement's start day. */
function agreementMonths(startsOn: string): string {
  const day = Number(startsOn.slice(8, 10));
  return day === 1 ? "Each month is a calendar month." : `Each month runs from the ${ordinal(day)} to the ${ordinal(day - 1)} of the next month.`;
}

export function InvoiceDocument({ invoice, settings }: { invoice: Invoice; settings: BillingSettings }) {
  const docType = invoice.docType === "receipt" ? "invoice" : invoice.docType;
  const money = (minor: number) => InvoiceMath.money(minor, invoice.currency);
  // Lines and the rows above the total drop an empty ".00"; the total keeps it.
  const short = (minor: number) => money(minor).replace(/\.00$/, "");
  const today = new ZonedCalendar(InvoiceContract.DEFAULT_TIME_ZONE).today();
  const isInvoice = docType === "invoice";
  const bankRows = (isInvoice || docType === "quote" || docType === "proforma") && invoice.bank ? InvoiceEmails.bankRows(invoice.bank) : [];
  const payOnline = InvoiceEmails.payOnline(invoice, settings);
  const hasPeriod = invoice.items.some((item) => item.period);
  const taxDoc = invoice.trn !== "" && invoice.taxRateBp > 0;
  const consultancy = invoice.layout === "consultancy";
  const settled = invoice.paidMinor + invoice.creditedMinor;
  /** Negative when a credit note on a paid invoice leaves money owed back to the client. */
  const remaining = invoice.totalMinor - settled;
  const number = invoice.number ?? "Assigned on issue";
  // A paid invoice shows when it was settled (the last payment's date) and nothing about collecting:
  // no terms, no payment desk, no "Payment:" term. The issued terms stay on the record.
  const paid = isInvoice && invoice.status === "paid";
  const paidOn = invoice.payments.at(-1)?.paidOn ?? invoice.paidAt?.toISOString().slice(0, 10) ?? invoice.dueDate;
  const related =
    invoice.relatedNumber &&
    (docType === "credit_note"
      ? (["Against invoice", invoice.relatedNumber] as const)
      : docType === "invoice"
        ? ([invoice.relatedNumber.startsWith(settings.prefixes.proforma) ? "From proforma" : "From quote", invoice.relatedNumber] as const)
        : null);

  return (
    <DocumentFrame title={DocumentFormat.title(invoice)} number={invoice.number} stamp={DocumentFormat.stamp(invoice, today)} settings={settings}>
      <section className="grid gap-8 text-sm leading-relaxed sm:grid-cols-[1fr_1fr_auto] print:grid-cols-[1fr_1fr_auto]">
        <FromBlock settings={settings} trn={invoice.trn} />
        <div>
          <h2 className={LABEL}>{docType === "quote" ? "Prepared for" : "Bill to"}</h2>
          <p className="mt-3 font-serif text-lg font-bold text-canvas">{invoice.clientName}</p>
          <p className="mt-1 text-slate-500">
            {invoice.clientAddress && <span className="block whitespace-pre-line">{invoice.clientAddress}</span>}
            {invoice.clientEmail && <span className="block break-all">{invoice.clientEmail}</span>}
            {invoice.clientPhone && <span className="block">{invoice.clientPhone}</span>}
          </p>
        </div>
        <div>
          <h2 className={LABEL}>Details</h2>
          <dl className="mt-3 grid grid-cols-[auto_1fr] items-baseline gap-x-5 gap-y-1.5">
            <dt className={ROW_LABEL}>{DocumentFormat.label(invoice)} no.</dt>
            <dd className="font-semibold whitespace-nowrap text-slate-900">{number}</dd>
            <dt className={ROW_LABEL}>Issued</dt>
            <dd className="font-semibold text-slate-900">{invoice.issueDate ? InvoiceEmails.day(invoice.issueDate) : "On issue"}</dd>
            {docType !== "credit_note" && (
              <>
                <dt className={ROW_LABEL}>{docType === "quote" ? "Valid until" : paid ? "Paid on" : "Due"}</dt>
                <dd className="font-semibold text-slate-900">{InvoiceEmails.day(paid ? paidOn : invoice.dueDate)}</dd>
              </>
            )}
            {/* Invoices show the due date (and the Terms section below); a quote's proposed terms appear nowhere else. */}
            {docType === "quote" && (
              <>
                <dt className={ROW_LABEL}>Payment terms</dt>
                <dd className="font-semibold text-slate-900">{InvoiceContract.termsLabel(invoice.paymentTerms, invoice.termsDays)}</dd>
              </>
            )}
            {related && (
              <>
                <dt className={ROW_LABEL}>{related[0]}</dt>
                <dd className="font-semibold whitespace-nowrap text-slate-900">{related[1]}</dd>
              </>
            )}
          </dl>
        </div>
      </section>

      {consultancy && (
        <>
          <TextBlock title="Scope" text={invoice.sections.scope} className="mt-10 print:mt-6" />
          <TextBlock title="Deliverables" text={invoice.sections.deliverables} />
        </>
      )}

      <div className="mt-10 overflow-x-auto print:mt-6 print:overflow-visible">
        {consultancy && <h2 className={`${LABEL} mb-3`}>Fees</h2>}
        <table className="w-full min-w-[540px] border-t-2 border-canvas text-sm">
          <thead>
            <tr className="border-b border-slate-200 text-left">
              <th className={`${TH} w-14`}>No.</th>
              <th className={`${TH} w-full`}>Description</th>
              {hasPeriod && <th className={TH}>{consultancy ? "Date" : "Period"}</th>}
              <th className={`${TH} text-right`}>Qty</th>
              <th className={`${TH} text-right`}>Unit price</th>
              {taxDoc && <th className={`${TH} text-right`}>VAT</th>}
              <th className={`${TH} text-right`}>Amount</th>
            </tr>
          </thead>
          <tbody>
            {invoice.items.map((item, index) => (
              <tr key={index} className="border-b border-slate-200 align-top">
                <td className="px-3 py-4 print:py-2 font-mono text-slate-500">{String(index + 1).padStart(2, "0")}</td>
                <td className="px-3 py-4 print:py-2">
                  <p className="font-semibold text-slate-900">{item.description}</p>
                  {item.detail && <p className="mt-0.5 text-slate-500 print:text-xs print:leading-snug">{item.detail}</p>}
                </td>
                {hasPeriod && (
                  <td className="px-3 py-4 print:py-2 whitespace-nowrap text-slate-900">{item.period ? InvoiceEmails.period(item.period) : "—"}</td>
                )}
                <td className="px-3 py-4 print:py-2 text-right whitespace-nowrap tabular-nums">
                  {item.quantity}
                  {item.unit && <span className="ml-1 text-xs text-slate-500">{SettingsContract.unitLabel(settings, item.unit, item.quantity)}</span>}
                </td>
                <td className="px-3 py-4 print:py-2 text-right whitespace-nowrap tabular-nums">{short(item.unitMinor)}</td>
                {taxDoc && <td className="px-3 py-4 print:py-2 text-right whitespace-nowrap tabular-nums">{InvoiceMath.percent(invoice.taxRateBp)}%</td>}
                <td className="px-3 py-4 print:py-2 text-right font-bold whitespace-nowrap text-slate-900 tabular-nums">{short(item.amountMinor)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Totals stay with the lines; everything after them sits on the footer when printed, so extra lines grow into the gap. */}
      <div className="mt-8 flex justify-end print:mt-4">
        <dl className="grid w-full break-inside-avoid grid-cols-[1fr_auto] sm:w-[19rem] print:w-[19rem] gap-x-6 gap-y-2 rounded-md border border-slate-200 border-l-4 border-l-gold bg-slate-50 px-5 py-4 text-sm tabular-nums print:gap-y-1 print:px-4 print:py-2.5">
          <dt className="text-slate-500">Subtotal</dt>
          <dd className="text-right text-slate-500">{short(invoice.subtotalMinor)}</dd>
          {invoice.discountMinor > 0 && (
            <>
              <dt className="text-slate-500">Discount</dt>
              <dd className="text-right text-slate-500">−{short(invoice.discountMinor)}</dd>
            </>
          )}
          {invoice.taxRateBp > 0 && (
            <>
              <dt className="text-slate-500">VAT ({InvoiceMath.percent(invoice.taxRateBp)}%)</dt>
              <dd className="text-right text-slate-500">{short(invoice.taxMinor)}</dd>
            </>
          )}
          {isInvoice && settled > 0 && (
            <>
              <dt className="text-slate-500">Total</dt>
              <dd className="text-right text-slate-500">{short(invoice.totalMinor)}</dd>
              {invoice.paidMinor > 0 && (
                <>
                  <dt className="text-emerald-700">Paid to date</dt>
                  <dd className="text-right text-emerald-700">−{short(invoice.paidMinor)}</dd>
                </>
              )}
              {invoice.creditedMinor > 0 && (
                <>
                  <dt className="text-emerald-700">Credited</dt>
                  <dd className="text-right text-emerald-700">−{short(invoice.creditedMinor)}</dd>
                </>
              )}
            </>
          )}
          <div className="col-span-2 mt-1 flex items-center justify-between gap-4 border-t border-slate-200 pt-3 print:pt-2">
            <dt className=" text-xs font-semibold whitespace-nowrap text-slate-900 ">
              {isInvoice
                ? remaining < 0
                  ? "Credit owed"
                  : settled > 0
                    ? "Balance due"
                    : "Total due"
                : docType === "quote"
                  ? "Quote total"
                  : docType === "proforma"
                    ? "Total"
                    : "Credit total"}
            </dt>
            <dd className="font-serif text-2xl font-bold whitespace-nowrap text-canvas print:text-xl">
              {money(isInvoice ? Math.abs(remaining) : invoice.totalMinor)}
            </dd>
          </div>
        </dl>
      </div>

      {consultancy && (
        <>
          <TextBlock title="Expenses" text={invoice.sections.expenses} />
          <TextBlock title="Assumptions" text={invoice.sections.assumptions} />
        </>
      )}

      {invoice.agreement && (
        <TextBlock
          title="Agreement"
          text={[
            `Runs from ${InvoiceEmails.day(invoice.agreement.startsOn)}${invoice.agreement.endsOn ? ` to ${InvoiceEmails.day(invoice.agreement.endsOn)}` : ", with no end date"}. ${agreementMonths(invoice.agreement.startsOn)}`,
            invoice.agreement.hoursPerMonth !== null &&
              `${invoice.agreement.hoursPerMonth} hours of 1-on-1 sessions are included each month. Unused hours don't carry over; more hours need approval and may be charged at the agreed rate.`,
            "Accepting it online, with the terms and conditions, makes it your agreement. No signature is needed.",
          ]
            .filter(Boolean)
            .join("\n")}
        />
      )}

      <div className="print:mt-auto">
        {/* A quote shows the bank it will be paid into; only an unpaid invoice adds instructions and the online link. */}
        {(bankRows.length > 0 || (isInvoice && (invoice.paymentInstructions || payOnline))) && !paid && (
          <section className="mt-10 break-inside-avoid print:mt-4">
            <h2 className={LABEL}>Payment desk</h2>
            {bankRows.length > 0 && (
              <dl className="mt-2 grid grid-cols-[auto_1fr] items-baseline gap-x-6 gap-y-0.5 text-sm sm:grid-cols-[auto_1fr_auto_1fr] print:grid-cols-[auto_1fr_auto_1fr]">
                {bankRows.map(([label, value]) => (
                  <div key={label} className="contents">
                    <dt className={ROW_LABEL}>{label === "Bank name" ? "Bank" : label === "Account number" ? "Account no." : label}</dt>
                    <dd className={`break-words text-slate-900 ${CODE_ROWS.has(label) ? "font-mono" : "font-semibold"}`}>{value}</dd>
                  </div>
                ))}
                <dt className={ROW_LABEL}>Reference</dt>
                <dd className="font-mono text-slate-900">{invoice.number ?? `${DocumentFormat.label(invoice)} number`}</dd>
              </dl>
            )}
            {isInvoice && payOnline && (
              <dl className="mt-2 grid grid-cols-[auto_1fr] items-baseline gap-x-6 text-sm">
                <dt className={ROW_LABEL}>Pay online</dt>
                <dd className="break-all">
                  <a href={invoice.paymentLink} className="text-xs font-semibold text-canvas underline">
                    {invoice.paymentLink}
                  </a>
                  {settings.card.note && <span className="mt-0.5 block text-xs text-slate-500">{settings.card.note}</span>}
                </dd>
              </dl>
            )}
            {isInvoice && invoice.paymentInstructions && <p className="mt-3 text-sm whitespace-pre-line text-slate-500">{invoice.paymentInstructions}</p>}
          </section>
        )}
        <TextBlock title="Notes" text={invoice.notes} />
        <ThankYou firstName={InvoiceEmails.firstName(invoice.clientName)} message={THANKS[docType](settings.business.name)} />
        <TermsBlock text={settings.documents[docType].terms} omit={paid ? "Payment" : undefined} />
      </div>
    </DocumentFrame>
  );
}
