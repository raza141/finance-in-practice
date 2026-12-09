import type { Metadata } from "next";
import Link from "next/link";

import { PageHeader } from "@/domains/admin/components/PageHeader";
import { PendingButton } from "@/domains/admin/components/PendingButton";
import { syncBooks } from "@/domains/accounting/actions/books";
import { LectureRepository } from "@/domains/billing/server/LectureRepository";
import { AdminAuth } from "@/domains/admin/server/AdminAuth";
import { JournalRepository } from "@/domains/accounting/server/JournalRepository";
import { ZonedCalendar } from "@/domains/booking/services/ZonedCalendar";
import { InvoiceContract } from "@/domains/invoices/services/InvoiceContract";
import { InvoiceMath } from "@/domains/invoices/services/InvoiceMath";
import type { Currency } from "@/domains/invoices/types";

export const metadata: Metadata = { title: "Accounts" };

const ago = (at: Date) => {
  const minutes = Math.max(0, Math.round((Date.now() - at.getTime()) / 60_000));
  return minutes < 1
    ? "just now"
    : minutes < 60
      ? `${minutes} min ago`
      : minutes < 1440
        ? `${Math.round(minutes / 60)} h ago`
        : `${Math.round(minutes / 1440)} d ago`;
};
const H2 = "mt-10 text-lg";
const TH = "py-2 pr-4 text-left text-xs font-normal text-muted";
const TD = "py-2 pr-4";
const NUM = "py-2 pl-4 text-right tabular-nums";
const monthName = (month: string) => new Date(`${month}-01T00:00:00Z`).toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });
const daysBetween = (from: string, to: string) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);

/** The books: revenue, invoiced, collected and owed per month, who owes what, and the trial balance. Everything is read from the journal. */
export default async function AccountsPage() {
  await AdminAuth.requireOwner();
  const repo = JournalRepository.fromEnv();
  if (!repo) return <p className="text-muted">The database is not configured.</p>;
  const today = new ZonedCalendar(InvoiceContract.DEFAULT_TIME_ZONE).today();
  // Reads the books as the last sync left them (login or Update now); opening the page writes nothing.
  const [months, receivables, trial, unbilled, settings] = await Promise.all([
    repo.months(),
    repo.receivables(),
    repo.trial(),
    repo.unbilled(),
    LectureRepository.fromEnv()?.settings(),
  ]);

  const currencies = [...new Set([...months.map((m) => m.currency), ...receivables.map((r) => r.currency)])] as Currency[];
  const money = (minor: number, currency: Currency) => InvoiceMath.money(minor, currency);
  const balanced = trial.every((_, i, all) => all.filter((r) => r.currency === all[i].currency).reduce((n, r) => n + r.debitMinor - r.creditMinor, 0) === 0);

  return (
    <div>
      <PageHeader
        title="Accounts"
        actions={
          <form action={syncBooks}>
            <PendingButton
              pendingLabel="Updating…"
              className="inline-flex h-9 items-center rounded-md border border-line px-3.5 text-sm text-muted transition-colors hover:border-quant/50 hover:text-ink"
            >
              Update now
            </PendingButton>
          </form>
        }
      />
      <p className="mt-4 text-xs text-muted">{settings?.lastSyncAt ? `Updated ${ago(settings.lastSyncAt)}` : "Not updated yet"}</p>

      {unbilled.length > 0 && (
        <p className="mt-4 text-sm">
          Taught, already in revenue, not yet on an invoice: {unbilled.map((u) => `${money(u.amountMinor, u.currency)} (${u.lectures} lectures)`).join(" · ")}{" "}
          <Link href="/admin/lectures" className="text-quant hover:underline">
            Lectures
          </Link>
        </p>
      )}

      {currencies.length === 0 && <p className="mt-6 text-muted">Nothing in the books yet.</p>}
      {currencies.map((currency) => {
        const rows = months
          .filter((m) => m.currency === currency)
          .slice(-12)
          .reverse();
        const owing = receivables.filter((r) => r.currency === currency);
        return (
          <section key={currency}>
            <h2 className={H2}>Month by month · {currency}</h2>
            <div className="mt-3 overflow-x-auto">
              <table className="w-full min-w-[34rem] text-sm">
                <thead>
                  <tr>
                    <th className={TH}>Month</th>
                    <th className={`${TH} text-right`}>Revenue</th>
                    <th className={`${TH} text-right`}>Invoiced</th>
                    <th className={`${TH} text-right`}>Collected</th>
                    <th className={`${TH} text-right`}>Owed at month end</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((m) => (
                    <tr key={m.month} className="border-t border-line">
                      <td className={TD}>{monthName(m.month)}</td>
                      <td className={NUM}>{money(m.revenueMinor, currency)}</td>
                      <td className={NUM}>{money(m.invoicedMinor, currency)}</td>
                      <td className={NUM}>{money(m.collectedMinor, currency)}</td>
                      <td className={NUM}>{money(m.outstandingMinor, currency)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <h2 className={H2}>Who owes you · {currency}</h2>
            {owing.length === 0 ? (
              <p className="mt-3 text-muted">Nobody.</p>
            ) : (
              <div className="mt-3 overflow-x-auto">
                <table className="w-full min-w-[28rem] text-sm">
                  <thead>
                    <tr>
                      <th className={TH}>Student</th>
                      <th className={`${TH} text-right`}>Owes</th>
                      <th className={`${TH} text-right`}>Oldest due</th>
                      <th className={`${TH} text-right`}>Days late</th>
                    </tr>
                  </thead>
                  <tbody>
                    {owing.map((r) => {
                      const late = r.oldestDue ? daysBetween(r.oldestDue, today) : 0;
                      return (
                        <tr key={`${r.clientId}-${r.currency}`} className="border-t border-line">
                          <td className={TD}>
                            {r.clientId ? (
                              <Link href={`/admin/clients/${r.clientId}`} className="hover:underline">
                                {r.clientName}
                              </Link>
                            ) : (
                              r.clientName
                            )}
                          </td>
                          <td className={NUM}>{money(r.owedMinor, currency)}</td>
                          <td className={NUM}>{r.oldestDue ?? "–"}</td>
                          <td className={`${NUM} ${late > 0 ? "text-gold" : ""}`}>{late > 0 ? late : "–"}</td>
                        </tr>
                      );
                    })}
                    <tr className="border-t border-line font-medium">
                      <td className={TD}>Total</td>
                      <td className={NUM}>
                        {money(
                          owing.reduce((n, r) => n + r.owedMinor, 0),
                          currency,
                        )}
                      </td>
                      <td />
                      <td />
                    </tr>
                  </tbody>
                </table>
              </div>
            )}
          </section>
        );
      })}

      {trial.length > 0 && (
        <section>
          <h2 className={H2}>Trial balance {balanced ? "· balanced" : "· does not balance"}</h2>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-[28rem] text-sm">
              <thead>
                <tr>
                  <th className={TH}>Account</th>
                  <th className={`${TH} text-right`}>Debit</th>
                  <th className={`${TH} text-right`}>Credit</th>
                </tr>
              </thead>
              <tbody>
                {trial.map((r) => (
                  <tr key={`${r.currency}-${r.account}`} className="border-t border-line">
                    <td className={TD}>
                      {r.account} · {r.name} · {r.currency}
                    </td>
                    <td className={NUM}>{money(r.debitMinor, r.currency)}</td>
                    <td className={NUM}>{money(r.creditMinor, r.currency)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
