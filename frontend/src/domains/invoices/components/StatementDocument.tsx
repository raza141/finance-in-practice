import type { BillingSettings } from "@/domains/settings/types";

import { InvoiceEmails } from "../services/InvoiceEmails";
import type { StatementSection } from "../services/Ledger";
import type { Usage } from "@/domains/accounting/services/Allowances";
import { InvoiceMath } from "../services/InvoiceMath";
import type { BankDetails, Client, Currency } from "../types";
import { DocumentFrame, FromBlock, LABEL, ROW_LABEL } from "./DocumentParts";

const KIND: Record<StatementSection["rows"][number]["kind"], string> = {
  lecture: "Lecture",
  package: "Package",
  invoice: "Invoice",
  receipt: "Receipt (paid on the spot)",
  credit_note: "Credit note",
  payment: "Payment received",
  refund: "Refund",
  write_off: "Balance written off",
  hours_credit: "Unused hours credited",
};
const TH = "px-3 py-3 text-xs font-semibold text-slate-900 ";

const SHORT = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const day = (iso: string) => SHORT.format(new Date(`${iso}T00:00:00Z`));

/** A client's account for a stretch of days: balance brought forward, each lecture, payment and credit, balance due; per currency. */
export function StatementDocument({
  client,
  from,
  to,
  sections,
  settings,
  bank,
  usage = [],
}: {
  client: Client;
  from: string | null;
  to: string | null;
  sections: StatementSection[];
  settings: BillingSettings;
  bank: BankDetails | null;
  /** Package periods with the lectures taught inside them: hours only, nothing is charged here (the package was charged when sold). */
  usage?: Usage[];
}) {
  const groupRates = [
    ...new Set(sections.flatMap((s) => s.rows.filter((r) => r.perPersonMinor !== undefined).map((r) => `${s.currency} ${r.perPersonMinor}`))),
  ].map((k) => InvoiceMath.money(Number(k.slice(4)), k.slice(0, 3) as Currency));
  const hours = (minutes: number) => `${Math.round((minutes / 60) * 100) / 100} h`;
  const shownUsage = usage.filter((u) => (!to || u.start <= to) && (!from || !u.end || u.end >= from));
  const period = from && to ? `${day(from)} to ${day(to)}` : from ? `From ${day(from)}` : to ? `Up to ${day(to)}` : "All activity";
  return (
    <DocumentFrame title="Statement" number={period} settings={settings}>
      <section className="grid gap-8 text-sm leading-relaxed sm:grid-cols-2 print:grid-cols-2">
        <FromBlock settings={settings} trn={settings.vat.registered ? settings.vat.trn : ""} />
        <div>
          <h2 className={LABEL}>Account of</h2>
          <p className="mt-3 font-serif text-lg font-bold text-canvas">{client.name}</p>
          <p className="mt-1 text-slate-500">
            {client.address && <span className="block whitespace-pre-line">{client.address}</span>}
            {client.email && <span className="block break-all">{client.email}</span>}
            {client.phone && <span className="block">{client.phone}</span>}
          </p>
        </div>
      </section>

      {sections.length === 0 && <p className="mt-10 text-sm text-slate-500">No activity and no balance for this period.</p>}
      {sections.map((section) => {
        const money = (minor: number) => InvoiceMath.money(minor, section.currency);
        return (
          <section key={section.currency} className="mt-10 break-inside-avoid print:mt-6">
            <table className="w-full border-t-2 border-canvas text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-left">
                  <th className={TH}>Date</th>
                  <th className={TH}>Description</th>
                  <th className={`${TH} text-right`}>Hours</th>
                  <th className={`${TH} text-right`}>Rate / h</th>
                  <th className={`${TH} text-right`}>Charges</th>
                  <th className={`${TH} text-right`}>Payments</th>
                  <th className={`${TH} text-right`}>Balance</th>
                </tr>
              </thead>
              <tbody>
                <tr className="border-b border-slate-200">
                  <td className="px-3 py-3 text-slate-500" colSpan={6}>
                    Balance brought forward ({section.currency})
                  </td>
                  <td className="px-3 py-3 text-right font-semibold whitespace-nowrap tabular-nums">{money(section.openingMinor)}</td>
                </tr>
                {section.rows.map((row, index) => (
                  <tr key={index} className="border-b border-slate-200">
                    <td className="px-3 py-3 whitespace-nowrap text-slate-500">{InvoiceEmails.day(row.date)}</td>
                    <td className="px-3 py-3">
                      {row.description ?? KIND[row.kind]}{" "}
                      {row.kind !== "lecture" && row.number && <span className="font-mono whitespace-nowrap text-slate-500">{row.number}</span>}
                    </td>
                    <td className="px-3 py-3 text-right whitespace-nowrap tabular-nums">{row.hours !== undefined ? row.hours : ""}</td>
                    <td className="px-3 py-3 text-right whitespace-nowrap tabular-nums">{row.rateMinor !== undefined ? money(row.rateMinor) : ""}</td>
                    <td className="px-3 py-3 text-right whitespace-nowrap tabular-nums">{row.debitMinor ? money(row.debitMinor) : ""}</td>
                    <td className="px-3 py-3 text-right whitespace-nowrap text-emerald-700 tabular-nums">
                      {row.creditMinor ? `−${money(row.creditMinor)}` : ""}
                    </td>
                    <td className="px-3 py-3 text-right whitespace-nowrap tabular-nums">{money(row.balanceMinor)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="mt-4 flex justify-end">
              <dl className="flex items-center gap-6 rounded-md border border-slate-200 border-l-4 border-l-gold bg-slate-50 px-6 py-4">
                <dt className={ROW_LABEL}>{section.closingMinor < 0 ? "In credit" : "Balance due"}</dt>
                <dd className="font-serif text-2xl font-bold text-canvas">{money(Math.abs(section.closingMinor))}</dd>
              </dl>
            </div>
          </section>
        );
      })}
      {groupRates.length > 0 && (
        <p className="mt-6 text-xs text-slate-500">
          Group lectures: each student is charged {groupRates.join(" and ")} per hour. The rate shown is for the whole group.
        </p>
      )}
      {shownUsage.map((u) => {
        const lectures = u.lectures.filter((l) => (!from || l.date >= from) && (!to || l.date <= to));
        return (
          <section key={u.id} className="mt-8 break-inside-avoid">
            <h2 className={LABEL}>
              Package hours · {u.label} · {day(u.start)}
              {u.end ? ` to ${day(u.end)}` : ""}
            </h2>
            <table className="mt-2 w-full text-sm">
              <tbody>
                {lectures.map((l) => (
                  <tr key={l.id} className="border-b border-slate-200">
                    <td className="py-1.5 pr-4 text-slate-700">{day(l.date)}</td>
                    <td className="py-1.5 text-right text-slate-700">{hours(l.minutes)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="mt-2 text-sm font-semibold text-slate-900">
              {hours(u.usedMinutes)} used of {hours(u.totalMinutes)} · {hours(Math.max(u.totalMinutes - u.usedMinutes, 0))} left
            </p>
          </section>
        );
      })}
      {bank && (
        <section className="mt-8 break-inside-avoid">
          <h2 className={LABEL}>How to pay</h2>
          <dl className="mt-2 grid grid-cols-[auto_1fr] items-baseline gap-x-6 gap-y-0.5 text-sm sm:grid-cols-[auto_1fr_auto_1fr] print:grid-cols-[auto_1fr_auto_1fr]">
            {InvoiceEmails.bankRows(bank).map(([label, value]) => (
              <div key={label} className="contents">
                <dt className={ROW_LABEL}>{label === "Bank name" ? "Bank" : label === "Account number" ? "Account no." : label}</dt>
                <dd className="font-semibold break-words text-slate-900">{value}</dd>
              </div>
            ))}
            <dt className={ROW_LABEL}>Reference</dt>
            <dd className="font-semibold text-slate-900">{client.name}</dd>
          </dl>
        </section>
      )}
      <p className="mt-8 text-xs text-slate-500">Questions about this statement are handled by WhatsApp at {settings.business.phone}.</p>
    </DocumentFrame>
  );
}
