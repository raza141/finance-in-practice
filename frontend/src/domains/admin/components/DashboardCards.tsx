import Link from "next/link";
import type { ReactNode } from "react";

import { InvoiceMath } from "@/domains/invoices/services/InvoiceMath";
import type { Currency } from "@/domains/invoices/types";

import type { ChartBar } from "../services/DashboardMetrics";

const LABEL = "block text-xs font-medium text-muted";

/** One figure in the money line: shown only when it isn't zero (PatternFly: status counts list non-zero items only). */
export interface MoneyItem {
  text: string;
  href: string;
  /** Money that needs action (overdue): gold, as on the Needs-you row. */
  attention?: boolean;
}

/**
 * The month's money as one headline and one quiet line, not four equal boxes (docs/brand.md §7, "one headline number").
 * Like Stripe's home: the figure, its change and the period it covers, then the rest.
 */
export function MoneySummary({
  income,
  month,
  change,
  lastMonth,
  lastMonthName,
  items,
}: {
  income: string;
  month: string;
  change: number | null;
  lastMonth: string;
  lastMonthName: string;
  items: MoneyItem[];
}) {
  const trend = change === null ? `${lastMonthName}: ${lastMonth}` : change === 0 ? `Same as ${lastMonthName} (${lastMonth})` : `${change > 0 ? "Up" : "Down"} ${Math.abs(change)}% on ${lastMonthName} (${lastMonth})`;
  return (
    <section aria-labelledby="money-heading" className="rounded-xl border border-line bg-surface p-5 sm:p-6">
      <h2 id="money-heading" className="text-sm text-muted">
        Income in {month}
      </h2>
      <p className="mt-1 flex flex-wrap items-baseline gap-x-4 gap-y-1">
        <Link href="/admin/invoices" className="tabular-data text-3xl leading-tight text-ink hover:text-quant">
          {income}
        </Link>
        <span className={`text-sm ${change !== null && change < 0 ? "text-red-300" : "text-muted"}`}>{trend}</span>
      </p>
      {items.length > 0 && (
        <ul className="mt-4 flex flex-wrap gap-x-5 gap-y-2 border-t border-line pt-4 text-sm">
          {items.map((item) => (
            <li key={item.text}>
              <Link href={item.href} className={`tabular-nums hover:underline ${item.attention ? "text-gold" : "text-ink/90"}`}>
                {item.text}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** A titled block with an optional "view all" link. */
export function Panel({
  title,
  href,
  linkLabel = "View all",
  children,
  className = "",
}: {
  title: string;
  href?: string;
  linkLabel?: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={`rounded-xl border border-line bg-surface p-5 ${className}`}>
      <div className="mb-4 flex items-baseline justify-between gap-3">
        <h2 className={LABEL}>{title}</h2>
        {href && (
          <Link href={href} className="text-xs text-quant underline decoration-ink/30 underline-offset-4 hover:decoration-current">
            {linkLabel}
          </Link>
        )}
      </div>
      {children}
    </section>
  );
}

/** Paid income per month as plain CSS bars, current month in gold. */
export function IncomeChart({ currency, bars }: { currency: Currency; bars: readonly ChartBar[] }) {
  const max = Math.max(...bars.map((b) => b.totalMinor), 1);
  return (
    <figure>
      <div className="flex h-40 items-end gap-3" role="img" aria-label={`Income paid per month in ${currency}, last six months`}>
        {bars.map((bar, i) => {
          const current = i === bars.length - 1;
          return (
            <div key={bar.month} className="flex h-full flex-1 flex-col justify-end" title={`${bar.label}: ${InvoiceMath.money(bar.totalMinor, currency)}`}>
              <div className={`min-h-[2px] rounded-t ${current ? "bg-gold" : "bg-quant/50"}`} style={{ height: `${(bar.totalMinor / max) * 100}%` }} />
            </div>
          );
        })}
      </div>
      <div className="mt-2 flex gap-3">
        {bars.map((bar) => (
          <span key={bar.month} className="flex-1 text-center text-xs text-muted">
            {bar.label}
          </span>
        ))}
      </div>
      <figcaption className="mt-3 text-xs text-muted">
        Paid invoices, {currency}. Peak {InvoiceMath.money(max === 1 ? 0 : max, currency)}.
      </figcaption>
    </figure>
  );
}

export interface Attention {
  count: number;
  /** "bookings to confirm": read after the count. */
  text: string;
  href: string;
}

/** The dashboard's first row: only what needs the owner, each linking to where it's done. Gold means "needs you". */
export function NeedsYou({ items }: { items: readonly Attention[] }) {
  const open = items.filter((i) => i.count > 0);
  return (
    <section aria-labelledby="needs-you" className="mt-8">
      <h2 id="needs-you" className="text-sm text-muted">
        Needs you
      </h2>
      {open.length === 0 ? (
        <p className="mt-2 rounded-xl border border-line bg-surface p-5 text-sm text-muted">Nothing is waiting on you right now.</p>
      ) : (
        <ul className="mt-2 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
          {open.map((item) => (
            <li key={item.href + item.text}>
              <Link
                href={item.href}
                className="group flex h-full items-baseline gap-3 rounded-xl border border-gold/35 bg-gold/[0.06] px-4 py-3.5 transition-colors hover:border-gold/70 hover:bg-surface-raised"
              >
                <span className="tabular-data text-2xl leading-none text-gold">{item.count}</span>
                <span className="text-sm text-ink/90 group-hover:text-ink">{item.text}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
