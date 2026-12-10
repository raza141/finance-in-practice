import "server-only";

import { Database, type Sql } from "@/core/db/Database";
import type { Currency } from "@/domains/invoices/types";

import { ZonedCalendar } from "@/domains/booking/services/ZonedCalendar";
import { InvoiceContract } from "@/domains/invoices/services/InvoiceContract";

import { Allowances, type Pot, type Taught, type Usage } from "../services/Allowances";
import { JournalRules } from "../services/JournalRules";
import type { AccountBalance } from "../services/Reports";
import { ACCOUNT, type Account, type Entry, Line, MonthRow, Posted, Receivable, Source } from "../types";

interface SourceRow {
  id: string;
  client_id: string | null;
  currency: Currency;
  on_date: string;
  amount: number;
  number: string | null;
}

/** The journal's storage: brings it in line with the invoices tables, and reads the reports off it. */
export class JournalRepository {
  constructor(private readonly sql: Sql) {}

  static fromEnv(): JournalRepository | null {
    const sql = Database.sql();
    return sql ? new JournalRepository(sql) : null;
  }

  /** What belongs in the books today: lectures taught, issued invoices and quick receipts (their non-lecture part), sent credit notes, every payment. One student, or all. */
  async sources(clientId: string | null = null, today: string = new ZonedCalendar(InvoiceContract.DEFAULT_TIME_ZONE).today()): Promise<Source[]> {
    const docs = (await this.sql`
      SELECT id, client_id, currency, issue_date::text AS on_date, number, doc_type,
        -- the lecture lines of an invoice were booked the day they were taught; only the rest is booked here
        -- a package line was booked when the package was sold (Apply package), so an invoice for it is only a request for the money: it adds nothing here
        GREATEST(total_minor
          - COALESCE((SELECT SUM(l.amount_minor) FROM lectures l WHERE l.document_id = invoices.id AND l.state = 'invoiced'), 0)
          - COALESCE((SELECT SUM((e->>'amountMinor')::bigint) FROM jsonb_array_elements(invoices.items) e
                      WHERE EXISTS (SELECT 1 FROM client_agreements a WHERE a.client_id = invoices.client_id AND a.defer_revenue
                              -- a line linked to the package agreement, or an unlinked package line issued within two months of when a package began (before or after it)
                              AND (e->>'agreementId' = a.id::text OR (e->>'agreementId' IS NULL AND e->>'code' = 'PKG' AND abs(a.starts_on - invoices.issue_date) <= 60)))), 0), 0) AS amount
      FROM invoices
      WHERE (${clientId}::uuid IS NULL OR client_id = ${clientId}::uuid)
        AND ((status IN ('sent', 'paid') AND (doc_type = 'invoice' OR (doc_type = 'receipt' AND related_id IS NULL
               -- a receipt for money received on account is just a receipt: its payment is the source, not a sale
               AND NOT EXISTS (SELECT 1 FROM invoice_payments op WHERE op.id = invoices.payment_id AND op.invoice_id IS NULL))))
         OR (doc_type = 'credit_note' AND status = 'sent'))
    `) as (SourceRow & { doc_type: string })[];
    const payments = (await this.sql`
      SELECT p.id, COALESCE(i.client_id, p.client_id) AS client_id, COALESCE(i.currency, p.currency) AS currency, p.paid_on::text AS on_date, p.amount_minor AS amount,
        COALESCE(i.number, r.number) AS number, COALESCE(i.id, r.id) AS document_id, (i.id IS NULL) AS on_account, p.method
      FROM invoice_payments p LEFT JOIN invoices i ON i.id = p.invoice_id
      LEFT JOIN LATERAL (SELECT id, number FROM invoices WHERE payment_id = p.id AND status <> 'void' LIMIT 1) r ON true
      WHERE ${clientId}::uuid IS NULL OR COALESCE(i.client_id, p.client_id) = ${clientId}::uuid
    `) as (SourceRow & {
      method: "bank" | "cash" | "card";
      document_id: string | null;
      on_account: boolean;
    })[];
    const settings = (await this.sql`SELECT go_live::text AS go_live FROM billing_settings LIMIT 1`) as {
      go_live: string;
    }[];
    const lectures = (await this.sql`
      SELECT l.id, l.client_id, l.currency, (l.starts_at AT TIME ZONE 'Asia/Dubai')::date::text AS on_date, l.amount_minor AS amount,
        COALESCE(s.name, NULLIF(l.course, ''), 'Tutoring') AS label, l.delivery, l.kind, l.party_size, l.rate_unit, l.rate_minor,
        COALESCE(l.minutes_override, l.calendar_minutes, 0) AS minutes
      FROM lectures l LEFT JOIN services s ON s.id = l.service_id
      WHERE (${clientId}::uuid IS NULL OR l.client_id = ${clientId}::uuid)
        AND l.billing = 'per_lecture' AND l.state IN ('unbilled', 'on_proforma', 'invoiced') AND l.amount_minor > 0 AND l.currency IS NOT NULL
        AND (l.delivery = 'delivered' OR (l.delivery IN ('cancelled', 'no_show') AND l.bill_cancelled))
        AND (l.source = 'manual' OR l.starts_at >= (${settings[0]?.go_live ?? "1970-01-01"}::text || ' 00:00+04')::timestamptz)
    `) as (SourceRow & {
      label: string;
      delivery: string;
      kind: string;
      party_size: number;
      rate_unit: string | null;
      rate_minor: number | null;
      minutes: number;
    })[];
    const expenses = clientId
      ? []
      : ((await this.sql`SELECT id, spent_on::text AS on_date, account, amount_minor AS amount, currency, paid_from, note, kind FROM expenses`) as {
          id: string;
          on_date: string;
          account: string;
          amount: number;
          currency: Currency;
          paid_from: "bank" | "cash" | "owner";
          note: string;
          kind: string;
        }[]);
    const { pots, taught } = await this.deferred(clientId);
    const allowances = Allowances.of(pots, taught, today);
    const adjustments = (await this.sql`
      SELECT id, client_id, currency, kind, on_date::text AS on_date, amount_minor AS amount, method, note
      FROM account_adjustments WHERE ${clientId}::uuid IS NULL OR client_id = ${clientId}::uuid
    `) as {
      id: string;
      client_id: string;
      currency: Currency;
      kind: "refund" | "write_off";
      on_date: string;
      amount: number;
      method: "bank" | "cash" | null;
      note: string;
    }[];
    return [
      ...allowances,
      ...adjustments.map((a): Source => ({
        kind: a.kind,
        id: a.id,
        clientId: a.client_id,
        currency: a.currency,
        date: a.on_date,
        amountMinor: Number(a.amount),
        memo: `${a.kind === "refund" ? "Refund" : "Written off"}${a.note ? ` · ${a.note}` : ""}`.slice(0, 200),
        description: a.kind === "refund" ? "Refund of credit" : "Balance written off",
        ...(a.method ? { method: a.method } : {}),
      })),
      ...expenses.map((x): Source => ({
        kind: "expense",
        id: x.id,
        clientId: null,
        currency: x.currency,
        date: x.on_date,
        amountMinor: Number(x.amount),
        memo: `${x.kind === "drawing" ? "Drawing" : "Expense"}${x.note ? ` · ${x.note}` : ""}`.slice(0, 200),
        account: x.account,
        funding: x.paid_from,
      })),
      ...lectures.map((l): Source => {
        const delivered = l.delivery === "delivered";
        const party = Number(l.party_size);
        const hourly = l.rate_unit === "hour" && l.rate_minor !== null;
        const group = l.kind === "group" ? (party > 1 ? ` (group of ${party})` : " (group)") : "";
        return {
          kind: "lecture",
          id: l.id,
          clientId: l.client_id,
          currency: l.currency,
          date: l.on_date,
          amountMinor: Number(l.amount),
          memo: `${delivered ? "Lecture" : "Cancelled lecture"} ${l.on_date} · ${l.label}`.slice(0, 200),
          description: `${delivered ? "" : l.delivery === "no_show" ? "Missed lecture: " : "Cancelled lecture: "}${l.label}${group}`,
          ...(hourly
            ? {
                hours: Math.round((Number(l.minutes) / 60) * 100) / 100,
                rateMinor: Number(l.rate_minor) * party,
                ...(party > 1 ? { party, perPersonMinor: Number(l.rate_minor) } : {}),
              }
            : {}),
          ...(delivered ? {} : { revenueAccount: ACCOUNT.CANCELLATION_FEES }),
        };
      }),
      ...docs.map((d): Source => ({
        kind: d.doc_type === "credit_note" ? "credit_note" : "invoice",
        id: d.id,
        clientId: d.client_id,
        currency: d.currency,
        date: d.on_date,
        amountMinor: Number(d.amount),
        memo: `${d.doc_type === "credit_note" ? "Credit note" : d.doc_type === "receipt" ? "Receipt" : "Invoice"} ${d.number ?? ""}`.trim(),
        ref: d.number,
        documentId: d.id,
        description: d.doc_type === "credit_note" ? "Credit note" : d.doc_type === "receipt" ? "Receipt (paid on the spot)" : "Invoice",
      })),
      ...payments.map((p): Source => ({
        kind: "payment",
        id: p.id,
        clientId: p.client_id,
        currency: p.currency,
        date: p.on_date,
        amountMinor: Number(p.amount),
        memo: `Payment ${p.number ?? ""}`.trim(),
        method: p.method,
        ref: p.number,
        ...(p.document_id ? { documentId: p.document_id } : {}),
        description: p.on_account ? `Payment received (${p.method === "cash" ? "cash" : "bank transfer"})` : `Payment for invoice ${p.number ?? ""}`.trim(),
      })),
    ];
  }

  /** The packages sold through "Apply package" and the lectures taught inside them (one student, or all). */
  private async deferred(clientId: string | null): Promise<{ pots: Pot[]; taught: Taught[] }> {
    const rows = (await this.sql`
      SELECT a.id, a.client_id, a.currency, a.rate_minor, a.hours_per_month AS hours, a.unit, a.starts_on::text AS starts_on, a.lapse, a.rolled_from,
        CASE WHEN a.archived_at IS NULL THEN a.ends_on::text
             ELSE LEAST(COALESCE(a.ends_on, '9999-12-31'::date), GREATEST((a.archived_at AT TIME ZONE 'Asia/Dubai')::date, a.starts_on))::text END AS ends_on,
        COALESCE(NULLIF(split_part(a.scope, ':', 1), ''), 'Package') AS label,
        (a.archived_at IS NULL OR (a.archived_at AT TIME ZONE 'Asia/Dubai')::date >= a.ends_on) AS by_days
      FROM client_agreements a
      WHERE a.defer_revenue AND a.hours_per_month IS NOT NULL AND a.unit IN ('package', 'month') AND (${clientId}::uuid IS NULL OR a.client_id = ${clientId}::uuid)
    `) as {
      id: string;
      client_id: string;
      currency: Currency;
      rate_minor: number;
      hours: string;
      unit: string;
      starts_on: string;
      ends_on: string | null;
      label: string;
      by_days: boolean | null;
      lapse: "forfeit" | "credit" | "rollover" | null;
      rolled_from: string | null;
    }[];
    const taught = rows.length
      ? ((await this.sql`
          SELECT l.id, l.client_id, (l.starts_at AT TIME ZONE 'Asia/Dubai')::date::text AS date, COALESCE(l.minutes_override, l.calendar_minutes, 0) AS minutes
          FROM lectures l WHERE l.billing = 'covered' AND l.delivery = 'delivered' AND l.state <> 'void' AND l.client_id = ANY(${rows.map((p) => p.client_id)}::uuid[])
        `) as {
          id: string;
          client_id: string;
          date: string;
          minutes: number;
        }[])
      : [];
    return {
      pots: rows.map((p) => ({
        id: p.id,
        clientId: p.client_id,
        currency: p.currency,
        label: p.label,
        priceMinor: Number(p.rate_minor),
        hours: Number(p.hours),
        startsOn: p.starts_on,
        endsOn: p.ends_on,
        monthly: p.unit === "month",
        byDays: p.by_days === true,
        lapse: p.lapse,
        rolledFrom: p.rolled_from,
      })),
      taught: taught.map((t) => ({
        id: t.id,
        clientId: t.client_id,
        date: t.date,
        minutes: Number(t.minutes),
      })),
    };
  }

  /** Each package period of one student with the lectures taught inside it, for their statement. */
  async usage(clientId: string, today: string = new ZonedCalendar(InvoiceContract.DEFAULT_TIME_ZONE).today()): Promise<Usage[]> {
    const { pots, taught } = await this.deferred(clientId);
    return Allowances.usage(pots, taught, today);
  }

  /** What is left of the package a student is on today (null when none, or nothing is left): the hours and what they are worth. */
  async leftover(
    clientId: string,
    today: string = new ZonedCalendar(InvoiceContract.DEFAULT_TIME_ZONE).today(),
  ): Promise<{ minutes: number; valueMinor: number } | null> {
    const { pots, taught } = await this.deferred(clientId);
    // only a live package (not already replaced) has hours that could still be lost
    const live = pots.filter((p) => p.lapse == null && (!p.endsOn || p.endsOn >= today));
    const period = Allowances.usage(live, taught, today).find((u) => u.start <= today && (!u.end || u.end >= today));
    if (!period) return null;
    const minutes = period.totalMinutes - period.usedMinutes;
    const valueMinor = period.valueMinor - period.earnedMinor;
    return minutes > 0 && valueMinor > 0 ? { minutes, valueMinor } : null;
  }

  /** What a student owes and holds in credit once everything is counted (for refusing a refund or write-off larger than either). */
  async position(clientId: string, currency: Currency): Promise<{ owedMinor: number; creditMinor: number }> {
    return JournalRules.position(await this.sources(clientId), clientId, currency);
  }

  private async posted(): Promise<Posted[]> {
    const rows = (await this.sql`
      SELECT e.source, e.source_id, e.kind, e.revision, e.entry_date::text AS date, e.client_id, e.currency, e.memo,
             json_agg(json_build_object('account', l.account, 'debit', l.debit_minor, 'credit', l.credit_minor)) AS lines
      FROM journal_entries e JOIN journal_lines l ON l.entry_id = e.id
      GROUP BY e.id
    `) as {
      source: Posted["source"];
      source_id: string;
      kind: Posted["kind"];
      revision: number;
      date: string;
      client_id: string | null;
      currency: Currency;
      memo: string;
      lines: { account: Account; debit: number; credit: number }[];
    }[];
    return rows.map((r) => ({
      source: r.source,
      sourceId: r.source_id,
      kind: r.kind,
      revision: Number(r.revision),
      date: r.date,
      clientId: r.client_id,
      currency: r.currency,
      memo: r.memo,
      lines: r.lines.map((l): Line => ({
        account: l.account,
        debitMinor: l.debit,
        creditMinor: l.credit,
      })),
    }));
  }

  /** Writes whatever the journal is missing, in one transaction; running it twice, or at once from two pages, writes nothing twice. Returns how many entries were added. */
  async sync(today: string): Promise<number> {
    const entries = JournalRules.plan(await this.sources(), await this.posted(), today, await this.closedThrough());
    if (entries.length === 0) return 0;
    const data = entries.map((e: Entry) => ({
      source: e.source,
      source_id: e.sourceId,
      kind: e.kind,
      revision: e.revision,
      client_id: e.clientId,
      currency: e.currency,
      entry_date: e.date,
      memo: e.memo,
      lines: e.lines.map((l) => ({
        account: l.account,
        debit: l.debitMinor,
        credit: l.creditMinor,
      })),
    }));
    await this.sql.query(
      `WITH data AS (
         SELECT * FROM jsonb_to_recordset($1::jsonb) AS x(source text, source_id uuid, kind text, revision int, client_id uuid, currency text, entry_date date, memo text, lines jsonb)
       ), e AS (
         INSERT INTO journal_entries (source, source_id, kind, revision, client_id, currency, entry_date, memo)
         SELECT source, source_id, kind, revision, client_id, currency, entry_date, memo FROM data
         ON CONFLICT (source, source_id, kind, revision) DO NOTHING
         RETURNING id, source, source_id, kind, revision
       )
       INSERT INTO journal_lines (entry_id, account, debit_minor, credit_minor)
       SELECT e.id, l.account, l.debit, l.credit
       FROM e JOIN data d ON d.source = e.source AND d.source_id = e.source_id AND d.kind = e.kind AND d.revision = e.revision
       CROSS JOIN LATERAL jsonb_to_recordset(d.lines) AS l(account text, debit int, credit int)`,
      [JSON.stringify(data)],
    );
    return entries.length;
  }

  /** Per currency and month: revenue earned (invoiced less credit notes), invoiced, collected, and what was still owed at the month's end. */
  /** The last day of the closed period, or null. */
  async closedThrough(): Promise<string | null> {
    const r = (await this.sql`SELECT closed_through::text AS d FROM billing_settings LIMIT 1`) as {
      d: string | null;
    }[];
    return r[0]?.d ?? null;
  }

  /** Every account's movement between two days (either end open), per currency, with its kind: the input to the reports. */
  async balances(from: string | null, to: string | null): Promise<AccountBalance[]> {
    const rows = (await this.sql`
      SELECT e.currency, a.code, a.name, a.kind, SUM(l.debit_minor) AS debit, SUM(l.credit_minor) AS credit
      FROM journal_lines l JOIN journal_entries e ON e.id = l.entry_id JOIN journal_accounts a ON a.code = l.account
      WHERE (${from}::date IS NULL OR e.entry_date >= ${from}::date) AND (${to}::date IS NULL OR e.entry_date <= ${to}::date)
      GROUP BY e.currency, a.code, a.name, a.kind ORDER BY e.currency, a.code
    `) as {
      currency: Currency;
      code: string;
      name: string;
      kind: AccountBalance["kind"];
      debit: string;
      credit: string;
    }[];
    return rows.map((r) => ({
      currency: r.currency,
      code: r.code,
      name: r.name,
      kind: r.kind,
      debitMinor: Number(r.debit),
      creditMinor: Number(r.credit),
    }));
  }

  /** Every journal line in a period, for the CSV export. */
  async lines(from: string | null, to: string | null) {
    return (await this.sql`
      SELECT e.entry_date::text AS date, e.source, e.kind, e.revision, e.currency, e.memo, l.account, l.debit_minor AS debit, l.credit_minor AS credit
      FROM journal_lines l JOIN journal_entries e ON e.id = l.entry_id
      WHERE (${from}::date IS NULL OR e.entry_date >= ${from}::date) AND (${to}::date IS NULL OR e.entry_date <= ${to}::date)
      ORDER BY e.entry_date, e.created_at, l.id
    `) as {
      date: string;
      source: string;
      kind: string;
      revision: number;
      currency: string;
      memo: string;
      account: string;
      debit: number;
      credit: number;
    }[];
  }

  /** Expenses and drawings, newest first. */
  async expenses() {
    return (await this.sql`
      SELECT x.id, x.spent_on::text AS date, x.kind, x.account, a.name AS account_name, x.amount_minor AS amount, x.currency, x.paid_from, x.note
      FROM expenses x JOIN journal_accounts a ON a.code = x.account ORDER BY x.spent_on DESC, x.created_at DESC LIMIT 200
    `) as {
      id: string;
      date: string;
      kind: string;
      account: string;
      account_name: string;
      amount: number;
      currency: Currency;
      paid_from: string;
      note: string;
    }[];
  }

  /** The accounts expenses and drawings can be charged to. */
  async expenseAccounts(): Promise<{ code: string; name: string }[]> {
    return (await this.sql`SELECT code, name FROM journal_accounts WHERE kind = 'expense' AND NOT is_summary AND is_active ORDER BY code`) as {
      code: string;
      name: string;
    }[];
  }

  async months(): Promise<MonthRow[]> {
    const rows = (await this.sql`
      SELECT e.currency, to_char(e.entry_date, 'YYYY-MM') AS month,
        COALESCE(SUM(CASE WHEN l.account LIKE '4%' THEN l.credit_minor - l.debit_minor END), 0) AS revenue,
        COALESCE(SUM(CASE WHEN l.account = '12000' AND e.source IN ('invoice', 'lecture', 'package') THEN l.debit_minor - l.credit_minor END), 0) AS invoiced,
        COALESCE(SUM(CASE WHEN l.account = '11001' THEN l.debit_minor - l.credit_minor END), 0) AS collected,
        COALESCE(SUM(CASE WHEN l.account = '12000' THEN l.debit_minor - l.credit_minor END), 0) AS owed_change
      FROM journal_entries e JOIN journal_lines l ON l.entry_id = e.id
      GROUP BY 1, 2 ORDER BY 1, 2
    `) as {
      currency: Currency;
      month: string;
      revenue: string;
      invoiced: string;
      collected: string;
      owed_change: string;
    }[];
    const running = new Map<Currency, number>();
    return rows.map((r) => {
      const outstandingMinor = (running.get(r.currency) ?? 0) + Number(r.owed_change);
      running.set(r.currency, outstandingMinor);
      return {
        currency: r.currency,
        month: r.month,
        revenueMinor: Number(r.revenue),
        invoicedMinor: Number(r.invoiced),
        collectedMinor: Number(r.collected),
        outstandingMinor,
      };
    });
  }

  /** Who owes what now, from the journal, with their oldest unpaid invoice's due date. */
  async receivables(): Promise<Receivable[]> {
    const rows = (await this.sql`
      SELECT e.client_id, COALESCE(c.name, 'Unknown') AS name, e.currency, SUM(l.debit_minor - l.credit_minor) AS owed,
        (SELECT MIN(i.due_date)::text FROM invoices i WHERE i.client_id = e.client_id AND i.currency = e.currency AND i.doc_type = 'invoice' AND i.status = 'sent') AS oldest
      FROM journal_entries e JOIN journal_lines l ON l.entry_id = e.id AND l.account = '12000'
      LEFT JOIN clients c ON c.id = e.client_id
      GROUP BY e.client_id, c.name, e.currency
      HAVING SUM(l.debit_minor - l.credit_minor) <> 0
      ORDER BY owed DESC
    `) as {
      client_id: string | null;
      name: string;
      currency: Currency;
      owed: string;
      oldest: string | null;
    }[];
    return rows.map((r) => ({
      clientId: r.client_id,
      clientName: r.name,
      currency: r.currency,
      owedMinor: Number(r.owed),
      oldestDue: r.oldest,
    }));
  }

  /** A student's refunds and write-offs, newest first. */
  async adjustments(
    clientId: string,
  ): Promise<{ id: string; kind: "refund" | "write_off"; onDate: string; amountMinor: number; currency: Currency; note: string }[]> {
    const rows = (await this.sql`
      SELECT id, kind, on_date::text AS on_date, amount_minor, currency, note FROM account_adjustments WHERE client_id = ${clientId}::uuid ORDER BY on_date DESC, created_at DESC
    `) as { id: string; kind: "refund" | "write_off"; on_date: string; amount_minor: number; currency: Currency; note: string }[];
    return rows.map((r) => ({ id: r.id, kind: r.kind, onDate: r.on_date, amountMinor: Number(r.amount_minor), currency: r.currency, note: r.note }));
  }

  /** What a student owes and what they hold in credit, per the journal. */
  async balanceOf(clientId: string, currency: Currency): Promise<{ owedMinor: number; creditMinor: number }> {
    const [row] = (await this.sql`
      SELECT COALESCE(SUM(CASE WHEN l.account = '12000' THEN l.debit_minor - l.credit_minor END), 0) AS owed,
             COALESCE(SUM(CASE WHEN l.account = '21000' THEN l.credit_minor - l.debit_minor END), 0) AS credit
      FROM journal_entries e JOIN journal_lines l ON l.entry_id = e.id WHERE e.client_id = ${clientId} AND e.currency = ${currency}
    `) as { owed: string; credit: string }[];
    return {
      owedMinor: Number(row?.owed ?? 0),
      creditMinor: Number(row?.credit ?? 0),
    };
  }

  /** Per currency and account: total debits and credits. The two columns must match. */
  async trial(): Promise<
    {
      currency: Currency;
      account: string;
      name: string;
      debitMinor: number;
      creditMinor: number;
    }[]
  > {
    const rows = (await this.sql`
      SELECT e.currency, a.code, a.name, SUM(l.debit_minor) AS debit, SUM(l.credit_minor) AS credit
      FROM journal_lines l JOIN journal_entries e ON e.id = l.entry_id JOIN journal_accounts a ON a.code = l.account
      GROUP BY e.currency, a.code, a.name ORDER BY e.currency, a.code
    `) as {
      currency: Currency;
      code: string;
      name: string;
      debit: string;
      credit: string;
    }[];
    return rows.map((r) => ({
      currency: r.currency,
      account: r.code,
      name: r.name,
      debitMinor: Number(r.debit),
      creditMinor: Number(r.credit),
    }));
  }

  /** Taught but not yet billed, at the rates frozen on each lecture: work done, not yet in the books as revenue. */
  async unbilled(): Promise<{ currency: Currency; amountMinor: number; lectures: number }[]> {
    const rows = (await this.sql`
      SELECT currency, SUM(amount_minor) AS amount, COUNT(*) AS n FROM lectures
      WHERE state = 'unbilled' AND billing = 'per_lecture' AND delivery = 'delivered' AND amount_minor IS NOT NULL
      GROUP BY currency
    `) as { currency: Currency; amount: string; n: string }[];
    return rows.map((r) => ({
      currency: r.currency,
      amountMinor: Number(r.amount),
      lectures: Number(r.n),
    }));
  }
}
