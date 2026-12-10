import type { Metadata } from "next";
import Link from "next/link";

import { PageHeader } from "@/domains/admin/components/PageHeader";
import { PendingButton } from "@/domains/admin/components/PendingButton";
import { syncBooks } from "@/domains/accounting/actions/books";
import { LectureRepository } from "@/domains/billing/server/LectureRepository";
import { AdminAuth } from "@/domains/admin/server/AdminAuth";
import { JournalRepository } from "@/domains/accounting/server/JournalRepository";
import { ZonedCalendar } from "@/domains/booking/services/ZonedCalendar";
import { addExpense, closePeriod, removeExpense } from "@/domains/accounting/actions/expenses";
import { Ageing } from "@/domains/accounting/services/Ageing";
import { Reports } from "@/domains/accounting/services/Reports";
import { FIELD } from "@/domains/admin/components/FormField";
import { RAISED_GOLD } from "@/core/components/ui/buttonStyles";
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

/** The books: revenue, invoiced, collected and owed per month, who owes what, and the trial balance. Everything is read from the journal. */
export default async function AccountsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await AdminAuth.requireOwner();
  const query = await searchParams;
  const one = (k: string) => (typeof query[k] === "string" ? (query[k] as string) : "");
  const tab = (["overview", "pnl", "balance", "trial", "expenses"] as const).find((t) => t === one("tab")) ?? "overview";
  const iso = (k: string) => (/^\d{4}-\d{2}-\d{2}$/.test(one(k)) ? one(k) : null);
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

  const to = iso("to") ?? today;
  const from = iso("from") ?? `${today.slice(0, 7)}-01`;
  const [period, upTo, aged, expenses, accountsList, closed] = await Promise.all([
    repo.balances(from, to),
    repo.balances(null, to),
    repo.sources().then((src) => Ageing.of(src, today)),
    repo.expenses(),
    repo.expenseAccounts(),
    repo.closedThrough(),
  ]);
  const nameOf = new Map(receivables.map((r) => [r.clientId, r.clientName]));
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

      <nav className="mt-5 flex flex-wrap gap-1 border-b border-line text-sm">
        {(
          [
            ["overview", "Overview"],
            ["pnl", "Profit and loss"],
            ["balance", "Balance sheet"],
            ["trial", "Trial balance"],
            ["expenses", "Expenses"],
          ] as const
        ).map(([key, label]) => (
          <Link
            key={key}
            href={`/admin/accounts?tab=${key}&from=${from}&to=${to}`}
            className={`-mb-px border-b-2 px-3 py-2 ${tab === key ? "border-gold text-ink" : "border-transparent text-muted hover:text-ink"}`}
          >
            {label}
          </Link>
        ))}
      </nav>
      {(tab === "pnl" || tab === "balance" || tab === "trial") && (
        <form method="get" className="mt-4 flex flex-wrap items-end gap-2">
          <input type="hidden" name="tab" value={tab} />
          {tab !== "balance" && tab !== "trial" && (
            <label className="text-xs text-muted">
              From
              <input name="from" type="date" defaultValue={from} className={`${FIELD} mt-1 py-1.5`} />
            </label>
          )}
          <label className="text-xs text-muted">
            {tab === "pnl" ? "To" : "As at"}
            <input name="to" type="date" defaultValue={to} max={today} className={`${FIELD} mt-1 py-1.5`} />
          </label>
          <button className="inline-flex h-9 items-center rounded-md border border-line px-3.5 text-sm text-muted hover:border-quant/50 hover:text-ink">
            Show
          </button>
          <a
            href={`/admin/accounts/export?from=${tab === "pnl" ? from : ""}&to=${to}`}
            className="inline-flex h-9 items-center rounded-md border border-line px-3.5 text-sm text-muted hover:border-quant/50 hover:text-ink"
          >
            Journal CSV
          </a>
        </form>
      )}

      {tab === "overview" && unbilled.length > 0 && (
        <p className="mt-4 text-sm">
          Taught, already in revenue, not yet on an invoice: {unbilled.map((u) => `${money(u.amountMinor, u.currency)} (${u.lectures} lectures)`).join(" · ")}{" "}
          <Link href="/admin/lectures" className="text-quant hover:underline">
            Lectures
          </Link>
        </p>
      )}

      {tab === "overview" && currencies.length === 0 && <p className="mt-6 text-muted">Nothing in the books yet.</p>}
      {tab === "overview" &&
        currencies.map((currency) => {
          const rows = months
            .filter((m) => m.currency === currency)
            .slice(-12)
            .reverse();
          const owing = aged.filter((r) => r.currency === currency);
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
                  <table className="w-full min-w-[34rem] text-sm">
                    <thead>
                      <tr>
                        <th className={TH}>Student</th>
                        <th className={`${TH} text-right`}>0–7 days</th>
                        <th className={`${TH} text-right`}>8–30</th>
                        <th className={`${TH} text-right`}>31–60</th>
                        <th className={`${TH} text-right`}>Over 60</th>
                        <th className={`${TH} text-right`}>Owes</th>
                      </tr>
                    </thead>
                    <tbody>
                      {owing.map((r) => (
                        <tr key={r.clientId} className="border-t border-line">
                          <td className={TD}>
                            <Link href={`/admin/clients/${r.clientId}`} className="hover:underline">
                              {nameOf.get(r.clientId) ?? "Student"}
                            </Link>
                          </td>
                          {r.buckets.map((b, i) => (
                            <td key={i} className={`${NUM} ${i === 3 && b > 0 ? "text-gold" : ""}`}>
                              {b ? money(b, currency) : "–"}
                            </td>
                          ))}
                          <td className={NUM}>{money(r.owedMinor, currency)}</td>
                        </tr>
                      ))}
                      <tr className="border-t border-line font-medium">
                        <td className={TD}>Total</td>
                        {[0, 1, 2, 3].map((i) => (
                          <td key={i} className={NUM}>
                            {money(
                              owing.reduce((n, r) => n + r.buckets[i], 0),
                              currency,
                            )}
                          </td>
                        ))}
                        <td className={NUM}>
                          {money(
                            owing.reduce((n, r) => n + r.owedMinor, 0),
                            currency,
                          )}
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          );
        })}

      {tab === "trial" && trial.length > 0 && (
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

      {tab === "pnl" &&
        [...new Set(period.map((r) => r.currency))].map((currency) => {
          const r = Reports.income(period.filter((x) => x.currency === currency));
          const rows = (title: string, list: { code: string; name: string; minor: number }[], total: number) => (
            <>
              <tr>
                <td className={`${TD} pt-5 text-muted`} colSpan={2}>
                  {title}
                </td>
              </tr>
              {list.map((l) => (
                <tr key={l.code} className="border-t border-line">
                  <td className={TD}>{l.name}</td>
                  <td className={NUM}>{money(l.minor, currency)}</td>
                </tr>
              ))}
              <tr className="border-t border-line font-medium">
                <td className={TD}>Total {title.toLowerCase()}</td>
                <td className={NUM}>{money(total, currency)}</td>
              </tr>
            </>
          );
          return (
            <section key={currency}>
              <h2 className={H2}>
                Profit and loss · {currency} · {from} to {to}
              </h2>
              <table className="mt-3 w-full max-w-xl text-sm">
                <tbody>
                  {rows("Revenue", r.revenue, r.revenueMinor)}
                  {rows("Expenses", r.expenses, r.expensesMinor)}
                  <tr className="border-t-2 border-line text-base font-medium">
                    <td className={TD}>{r.profitMinor >= 0 ? "Profit" : "Loss"}</td>
                    <td className={NUM}>{money(Math.abs(r.profitMinor), currency)}</td>
                  </tr>
                </tbody>
              </table>
            </section>
          );
        })}
      {tab === "pnl" && period.length === 0 && <p className="mt-6 text-muted">Nothing posted in these days.</p>}

      {tab === "balance" &&
        [...new Set(upTo.map((r) => r.currency))].map((currency) => {
          const b = Reports.balanceSheet(upTo.filter((x) => x.currency === currency));
          const block = (title: string, list: { code: string; name: string; minor: number }[], total: number, extra?: { name: string; minor: number }) => (
            <>
              <tr>
                <td className={`${TD} pt-5 text-muted`} colSpan={2}>
                  {title}
                </td>
              </tr>
              {list.map((l) => (
                <tr key={l.code} className="border-t border-line">
                  <td className={TD}>{l.name}</td>
                  <td className={NUM}>{money(l.minor, currency)}</td>
                </tr>
              ))}
              {extra && (
                <tr className="border-t border-line">
                  <td className={TD}>{extra.name}</td>
                  <td className={NUM}>{money(extra.minor, currency)}</td>
                </tr>
              )}
              <tr className="border-t border-line font-medium">
                <td className={TD}>Total {title.toLowerCase()}</td>
                <td className={NUM}>{money(total, currency)}</td>
              </tr>
            </>
          );
          return (
            <section key={currency}>
              <h2 className={H2}>
                Balance sheet · {currency} · as at {to} · {b.balanced ? "balances" : "does not balance"}
              </h2>
              <table className="mt-3 w-full max-w-xl text-sm">
                <tbody>
                  {block("Assets", b.assets, b.assetsMinor)}
                  {block("Liabilities", b.liabilities, b.liabilitiesMinor)}
                  {block("Equity", b.equity, b.equityMinor, { name: "Profit to date", minor: b.profitMinor })}
                </tbody>
              </table>
            </section>
          );
        })}

      {tab === "expenses" && (
        <section>
          {one("refused") && <p className="mt-4 text-sm text-gold">{one("refused")}</p>}
          <h2 className={H2}>Add an expense or drawing</h2>
          <form action={addExpense} className="mt-3 grid max-w-3xl grid-cols-2 gap-3 sm:grid-cols-3">
            <label className="text-xs text-muted">
              Date
              <input name="spentOn" type="date" required max={today} defaultValue={today} className={`${FIELD} mt-1`} />
            </label>
            <label className="text-xs text-muted">
              Amount (AED)
              <input name="amount" inputMode="decimal" required className={`${FIELD} mt-1`} />
            </label>
            <label className="text-xs text-muted">
              What
              <select name="kind" className={`${FIELD} mt-1`}>
                <option value="expense">Expense</option>
                <option value="drawing">Owner drawing (personal: family support, own use)</option>
              </select>
            </label>
            <label className="text-xs text-muted">
              Account
              <select name="account" className={`${FIELD} mt-1`}>
                {accountsList.map((a) => (
                  <option key={a.code} value={a.code}>
                    {a.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-xs text-muted">
              Paid from
              <select name="paidFrom" className={`${FIELD} mt-1`}>
                <option value="owner">My own pocket</option>
                <option value="bank">Bank</option>
                <option value="cash">Cash in hand</option>
              </select>
            </label>
            <label className="text-xs text-muted">
              Note
              <input name="note" maxLength={120} className={`${FIELD} mt-1`} />
            </label>
            <button className={`${RAISED_GOLD} col-span-2 h-11 sm:col-span-3`}>Add</button>
          </form>

          <h2 className={H2}>Recent</h2>
          {expenses.length === 0 ? (
            <p className="mt-3 text-muted">Nothing yet.</p>
          ) : (
            <div className="mt-3 overflow-x-auto">
              <table className="w-full min-w-[34rem] text-sm">
                <tbody>
                  {expenses.map((x) => (
                    <tr key={x.id} className="border-t border-line">
                      <td className={TD}>{x.date}</td>
                      <td className={TD}>
                        {x.kind === "drawing" ? "Owner drawing" : x.account_name}
                        {x.note ? <span className="text-muted"> · {x.note}</span> : null}
                      </td>
                      <td className={NUM}>{money(x.amount, x.currency)}</td>
                      <td className="py-2 pl-4 text-right">
                        <form action={removeExpense}>
                          <input type="hidden" name="id" value={x.id} />
                          <button className="text-xs text-gold hover:underline" aria-label={`Remove ${x.date} entry`}>
                            Remove
                          </button>
                        </form>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <h2 className={H2}>Close the books</h2>
          <form action={closePeriod} className="mt-3 flex flex-wrap items-end gap-2">
            <label className="text-xs text-muted">
              Closed through{closed ? "" : " (open)"}
              <input name="through" type="date" max={today} defaultValue={closed ?? ""} className={`${FIELD} mt-1 py-1.5`} />
            </label>
            <button className="inline-flex h-9 items-center rounded-md border border-line px-3.5 text-sm text-muted hover:border-quant/50 hover:text-ink">
              Save
            </button>
          </form>
        </section>
      )}
    </div>
  );
}
