import "server-only";

import { Database, type Sql } from "@/core/db/Database";
import type { Currency } from "@/domains/invoices/types";

import type { Delivery, Lecture, LectureDraft, LectureState } from "../types";

interface Row {
  id: string;
  client_id: string;
  client_name: string;
  source: Lecture["source"];
  booking_uid: string | null;
  session_log_id: string | null;
  kind: Lecture["kind"];
  course: string;
  service_id: string | null;
  group_size: number | null;
  party_size: number;
  service_code: string | null;
  service_name: string | null;
  starts_at: Date;
  delivery: Delivery;
  calendar_minutes: number | null;
  minutes_override: number | null;
  minutes: number;
  billing: Lecture["billing"];
  bill_cancelled: boolean;
  rate_minor: number | null;
  rate_unit: Lecture["rateUnit"];
  currency: Currency | null;
  rate_frozen: boolean;
  amount_minor: number | null;
  amount_custom: boolean;
  state: LectureState;
  document_id: string | null;
  billed_minutes: number | null;
  billed_delivery: Delivery | null;
  needs_review: string | null;
  note: string;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const COLUMNS = `l.id, l.client_id, c.name AS client_name, l.source, l.booking_uid, l.session_log_id, l.kind, l.course, l.service_id, l.group_size, l.party_size, s.code AS service_code, s.name AS service_name, l.starts_at, l.delivery,
  l.calendar_minutes, l.minutes_override, coalesce(l.minutes_override, l.calendar_minutes, 0) AS minutes, l.billing, l.bill_cancelled, l.rate_minor,
  l.rate_unit, l.currency, l.rate_frozen, l.amount_minor, l.amount_custom, l.state, l.document_id, l.billed_minutes, l.billed_delivery, l.needs_review, l.note`;

export interface BillingSettingsRow {
  goLive: string;
  lastSyncAt: Date | null;
  lastSyncError: string | null;
  /** What the last sync left for the owner: calendar bookings that match a typed lecture, and bookings from people who aren't clients. */
  attention: SyncAttention;
  /** The usual price per student per hour of a group lecture, in minor units. */
  groupRateMinor: number;
}

export interface SyncAttention {
  duplicates: { manualId: string; uid: string; startsAt: string }[];
  unmatched: { uid: string; start: string; email: string; name: string }[];
}

/** The lecture ledger (migration 084). All SQL for it lives here; billed rows are protected here, not just in the screens. */
export class LectureRepository {
  constructor(private readonly sql: Sql) {}

  static fromEnv(): LectureRepository | null {
    const sql = Database.sql();
    return sql ? new LectureRepository(sql) : null;
  }

  async settings(): Promise<BillingSettingsRow> {
    const [row] = (await this.sql`
      SELECT go_live::text AS go_live, last_sync_at, last_sync_error, attention, group_rate_minor FROM billing_settings WHERE id
    `) as {
      go_live: string;
      last_sync_at: Date | null;
      last_sync_error: string | null;
      attention: SyncAttention;
      group_rate_minor: number;
    }[];
    return {
      goLive: row.go_live,
      lastSyncAt: row.last_sync_at,
      lastSyncError: row.last_sync_error,
      attention: row.attention,
      groupRateMinor: row.group_rate_minor,
    };
  }

  /** Records that a sync ran; a good one also keeps what it left for the owner. */
  async stampSync(error: string | null, attention?: SyncAttention): Promise<void> {
    if (attention)
      await this.sql`UPDATE billing_settings SET last_sync_at = now(), last_sync_error = NULL, attention = ${JSON.stringify(attention)}::jsonb WHERE id`;
    else await this.sql`UPDATE billing_settings SET last_sync_at = now(), last_sync_error = ${error} WHERE id`;
  }

  /** Lectures from `from` (a Dubai date) on, newest first, plus every hand-typed one whatever its date. */
  async since(from: string, filter: { clientId?: string; state?: LectureState } = {}): Promise<Lecture[]> {
    const rows = (await this.sql.query(
      `SELECT ${COLUMNS} FROM lectures l JOIN clients c ON c.id = l.client_id LEFT JOIN services s ON s.id = l.service_id
       WHERE (l.starts_at >= ($1::date::text || ' 00:00+04')::timestamptz OR l.source = 'manual') AND l.state <> 'void'
         AND ($2::uuid IS NULL OR l.client_id = $2::uuid) AND ($3::text IS NULL OR l.state = $3)
       ORDER BY l.starts_at DESC LIMIT 2000`,
      [from, filter.clientId ?? null, filter.state ?? null],
    )) as Row[];
    return rows.map(LectureRepository.toLecture);
  }

  async byId(id: string): Promise<Lecture | null> {
    if (!UUID.test(id)) return null;
    const [row] = (await this.sql.query(
      `SELECT ${COLUMNS} FROM lectures l JOIN clients c ON c.id = l.client_id LEFT JOIN services s ON s.id = l.service_id WHERE l.id = $1`,
      [id],
    )) as Row[];
    return row ? LectureRepository.toLecture(row) : null;
  }

  /** These lectures, if they are the client's own. */
  async byIds(clientId: string, ids: readonly string[]): Promise<Lecture[]> {
    if (!UUID.test(clientId) || ids.length === 0 || ids.some((id) => !UUID.test(id))) return [];
    const rows = (await this.sql.query(
      `SELECT ${COLUMNS} FROM lectures l JOIN clients c ON c.id = l.client_id LEFT JOIN services s ON s.id = l.service_id WHERE l.client_id = $1 AND l.id = ANY ($2::uuid[])`,
      [clientId, [...ids]],
    )) as Row[];
    return rows.map(LectureRepository.toLecture);
  }

  /** Puts unbilled lectures on a proforma (or straight onto an invoice) and freezes what is billed (rate, length, status). Returns the ones that were still unbilled. */
  async claim(
    clientId: string,
    ids: readonly string[],
    documentId: string,
    actor: string,
    state: "on_proforma" | "invoiced" = "on_proforma",
  ): Promise<string[]> {
    const rows = (await this.sql`
      UPDATE lectures SET state = ${state}, document_id = ${documentId}, rate_frozen = true, needs_review = NULL,
        billed_minutes = coalesce(minutes_override, calendar_minutes, 0), billed_delivery = delivery, updated_at = now()
      WHERE client_id = ${clientId} AND id = ANY (${[...ids]}::uuid[]) AND state = 'unbilled' RETURNING id
    `) as { id: string }[];
    if (rows.length > 0) {
      await this
        .sql`INSERT INTO lecture_events (lecture_id, actor, kind, detail) SELECT id, ${actor}, ${state}, jsonb_build_object('document', ${documentId}::text) FROM lectures WHERE document_id = ${documentId}`;
    }
    return rows.map((r) => r.id);
  }

  /** A voided or abandoned proforma lets go of its lectures (`from` "invoiced": an invoice that could not be issued). */
  async release(documentId: string, actor: string, from: "on_proforma" | "invoiced" = "on_proforma"): Promise<void> {
    await this
      .sql`INSERT INTO lecture_events (lecture_id, actor, kind, detail) SELECT id, ${actor}, 'released', '{}'::jsonb FROM lectures WHERE document_id = ${documentId} AND state = ${from}`;
    await this.sql`
      UPDATE lectures SET state = 'unbilled', document_id = NULL, billed_minutes = NULL, billed_delivery = NULL, updated_at = now()
      WHERE document_id = ${documentId} AND state = ${from}
    `;
  }

  /** Lectures still held by a voided proforma (voided by any route) go back to unbilled. */
  async releaseVoided(): Promise<void> {
    await this.sql`
      INSERT INTO lecture_events (lecture_id, actor, kind, detail)
      SELECT l.id, 'system', 'released', '{}'::jsonb FROM lectures l JOIN invoices i ON i.id = l.document_id WHERE l.state = 'on_proforma' AND i.status = 'void'`;
    await this.sql`
      UPDATE lectures l SET state = 'unbilled', document_id = NULL, billed_minutes = NULL, billed_delivery = NULL, updated_at = now()
      FROM invoices i WHERE i.id = l.document_id AND l.state = 'on_proforma' AND i.status = 'void'`;
  }

  /** The proforma was paid: its lectures now sit on the invoice made from it. */
  async markInvoiced(proformaId: string, invoiceId: string): Promise<void> {
    await this
      .sql`UPDATE lectures SET state = 'invoiced', document_id = ${invoiceId}, updated_at = now() WHERE document_id = ${proformaId} AND state = 'on_proforma'`;
    await this
      .sql`INSERT INTO lecture_events (lecture_id, actor, kind, detail) SELECT id, 'owner', 'invoiced', jsonb_build_object('document', ${invoiceId}::text) FROM lectures WHERE document_id = ${invoiceId}`;
  }

  /** Hand-logged days (session_log) from go-live that the ledger doesn't hold yet. */
  async unlinkedLogs(from: string): Promise<{ id: string; clientId: string; onDate: string; minutes: number; note: string }[]> {
    const rows = (await this.sql`
      SELECT s.id, s.client_id, s.on_date::text AS on_date, s.minutes, s.note FROM session_log s
      WHERE s.on_date >= ${from}::date AND NOT EXISTS (SELECT 1 FROM lectures l WHERE l.session_log_id = s.id)
    `) as { id: string; client_id: string; on_date: string; minutes: number; note: string }[];
    return rows.map((r) => ({ id: r.id, clientId: r.client_id, onDate: r.on_date, minutes: r.minutes, note: r.note }));
  }

  /** The owner's corrected lengths for these bookings (session_log), by booking uid and client. */
  async corrections(uids: readonly string[]): Promise<Map<string, number>> {
    if (uids.length === 0) return new Map();
    const rows = (await this.sql`SELECT client_id, booking_uid, minutes FROM session_log WHERE booking_uid = ANY (${[...uids]}::text[])`) as {
      client_id: string;
      booking_uid: string;
      minutes: number;
    }[];
    return new Map(rows.map((r) => [`${r.client_id}:${r.booking_uid}`, r.minutes]));
  }

  /** A new lecture; false when the (client, booking) pair or hand-log row is already in the ledger. */
  async insert(d: LectureDraft, actor: string): Promise<boolean> {
    const state = d.billing === "covered" ? "covered" : "unbilled";
    const [row] = (await this.sql`
      INSERT INTO lectures (client_id, source, booking_uid, session_log_id, kind, course, service_id, starts_at, delivery, calendar_minutes, minutes_override,
                            billing, rate_minor, rate_unit, currency, rate_frozen, amount_minor, state, note)
      VALUES (${d.clientId}, ${d.source}, ${d.bookingUid}, ${d.sessionLogId}, ${d.kind}, ${d.course}, ${d.serviceId}, ${d.startsAt.toISOString()}, ${d.delivery},
              ${d.calendarMinutes}, ${d.minutesOverride}, ${d.billing}, ${d.rateMinor}, ${d.rateUnit}, ${d.currency},
              ${d.delivery === "delivered" && d.rateMinor !== null}, ${LectureRepository.amountOf(d)}, ${state}, ${d.note})
      ON CONFLICT DO NOTHING
      RETURNING id
    `) as { id: string }[];
    if (row) await this.event(row.id, actor, "created", { source: d.source });
    return Boolean(row);
  }

  /** A lecture the owner typed: one-on-one lectures also go into session_log so the student's hours and allowance count them. */
  async insertManual(d: LectureDraft, actor: string): Promise<void> {
    const state = d.billing === "covered" ? "covered" : "unbilled";
    const minutes = d.minutesOverride ?? 0;
    const common = [
      d.clientId,
      d.kind,
      d.course,
      d.startsAt.toISOString(),
      d.minutesOverride,
      d.billing,
      d.rateMinor,
      d.rateUnit,
      d.currency,
      d.rateMinor !== null,
      LectureRepository.amountOf(d),
      state,
      d.note,
      d.serviceId,
      d.groupSize,
      d.partySize,
    ];
    const columns = `client_id, source, session_log_id, kind, course, starts_at, delivery, minutes_override, billing, rate_minor, rate_unit, currency, rate_frozen, amount_minor, state, note, service_id, group_size, party_size`;
    const values = `$1, 'manual', %LOG%, $2, $3, $4, 'delivered', $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16`;
    const [row] = (await (d.kind === "one_on_one"
      ? this.sql.query(
          `WITH log AS (INSERT INTO session_log (client_id, on_date, minutes, note) VALUES ($1, ($4::timestamptz AT TIME ZONE 'Asia/Dubai')::date, ${minutes}, $13) RETURNING id)
           INSERT INTO lectures (${columns}) VALUES (${values.replace("%LOG%", "(SELECT id FROM log)")}) RETURNING id`,
          common,
        )
      : this.sql.query(`INSERT INTO lectures (${columns}) VALUES (${values.replace("%LOG%", "NULL")}) RETURNING id`, common))) as { id: string }[];
    await this.event(row.id, actor, "created", { source: "manual" });
  }

  /** Cal.com says something new about a lecture we have. Billed rows keep their figures: only the start moves, and a change in length or status is flagged. */
  async applySync(existing: Lecture, d: LectureDraft, review: string | null): Promise<void> {
    if (existing.state === "void") return;
    const open = existing.state === "unbilled" || existing.state === "covered";
    if (open) {
      const state = d.billing === "covered" ? "covered" : "unbilled";
      const rateFrozen = existing.rateFrozen;
      await this.sql`
        UPDATE lectures SET starts_at = ${d.startsAt.toISOString()}, delivery = ${d.delivery}, calendar_minutes = ${d.calendarMinutes},
          minutes_override = ${existing.source === "calendar" ? d.minutesOverride : existing.minutesOverride},
          billing = ${d.billing}, state = ${state}, course = ${d.course || existing.course}, needs_review = NULL,
          rate_minor = ${rateFrozen ? existing.rateMinor : d.rateMinor}, rate_unit = ${rateFrozen ? existing.rateUnit : d.rateUnit},
          currency = ${rateFrozen ? existing.currency : d.currency},
          rate_frozen = ${rateFrozen || (d.delivery === "delivered" && d.rateMinor !== null)},
          amount_minor = ${existing.amountCustom ? existing.amountMinor : LectureRepository.amountOf({ ...d, partySize: existing.partySize, minutesOverride: existing.source === "calendar" ? d.minutesOverride : existing.minutesOverride, rateMinor: rateFrozen ? existing.rateMinor : d.rateMinor, rateUnit: rateFrozen ? existing.rateUnit : d.rateUnit })},
          updated_at = now()
        WHERE id = ${existing.id}
          AND (starts_at, delivery, calendar_minutes, minutes_override, billing, rate_minor) IS DISTINCT FROM
              (${d.startsAt.toISOString()}::timestamptz, ${d.delivery}, ${d.calendarMinutes}::int, ${existing.source === "calendar" ? d.minutesOverride : existing.minutesOverride}::int, ${d.billing}, ${rateFrozen ? existing.rateMinor : d.rateMinor}::int)
      `;
      return;
    }
    await this.sql`
      UPDATE lectures SET starts_at = ${d.startsAt.toISOString()}, needs_review = ${review}, updated_at = now()
      WHERE id = ${existing.id} AND (starts_at, needs_review) IS DISTINCT FROM (${d.startsAt.toISOString()}::timestamptz, ${review}::text)
    `;
    if (review && review !== existing.needsReview) await this.event(existing.id, "sync", "review_raised", { reason: review });
  }

  /** Calendar moved a booking to a new uid (a reschedule): the same lecture, so the row follows it. */
  async moveUid(clientId: string, from: string, to: string): Promise<void> {
    await this.sql`UPDATE lectures SET booking_uid = ${to}, updated_at = now() WHERE client_id = ${clientId} AND booking_uid = ${from}
                   AND NOT EXISTS (SELECT 1 FROM lectures x WHERE x.client_id = ${clientId} AND x.booking_uid = ${to})`;
  }

  /** The owner ties a hand-typed lecture to the calendar booking it duplicates; the owner's length stays. */
  async link(id: string, uid: string): Promise<boolean> {
    const rows = (await this.sql`
      UPDATE lectures SET booking_uid = ${uid}, updated_at = now() WHERE id = ${id} AND booking_uid IS NULL AND state IN ('unbilled', 'covered') RETURNING id
    `) as unknown[];
    return rows.length > 0;
  }

  /** Bill (or not) a cancelled / no-show lecture; the amount defaults to the full lecture and can be edited. Unbilled rows only. */
  async setBillCancelled(id: string, bill: boolean, amountMinor: number | null): Promise<boolean> {
    const rows = (await this.sql`
      UPDATE lectures SET bill_cancelled = ${bill}, amount_minor = coalesce(${amountMinor}::int, amount_minor), amount_custom = ${amountMinor !== null},
        updated_at = now()
      WHERE id = ${id} AND state = 'unbilled' AND delivery IN ('cancelled', 'no_show') RETURNING id
    `) as unknown[];
    return rows.length > 0;
  }

  /** A typed rate on an unbilled lecture (a group line's price, or a student without an agreement). It freezes at once. */
  async setRate(id: string, rateMinor: number, unit: "hour" | "session", currency: Currency): Promise<boolean> {
    const rows = (await this.sql`
      UPDATE lectures SET rate_minor = ${rateMinor}, rate_unit = ${unit}, currency = ${currency}, rate_frozen = true, amount_custom = false,
        amount_minor = CASE WHEN ${unit} = 'hour' THEN round(${rateMinor}::numeric * coalesce(minutes_override, calendar_minutes, 0) * party_size / 60)::int ELSE ${rateMinor}::int END,
        updated_at = now()
      WHERE id = ${id} AND state = 'unbilled' RETURNING id
    `) as unknown[];
    if (rows.length > 0) await this.event(id, "owner", "rate_set", { rateMinor, unit });
    return rows.length > 0;
  }

  /** Flip a delivered lecture of a covered student to per-lecture or free: the owner's call, unbilled rows only. */
  async setBilling(id: string, billing: "per_lecture" | "free"): Promise<boolean> {
    const rows = (await this.sql`
      UPDATE lectures SET billing = ${billing}, state = 'unbilled', updated_at = now() WHERE id = ${id} AND state IN ('unbilled', 'covered') RETURNING id
    `) as unknown[];
    return rows.length > 0;
  }

  /** "Keep as billed": the owner accepts the change; the flag clears. */
  async clearReview(id: string): Promise<void> {
    await this.sql`UPDATE lectures SET needs_review = NULL, updated_at = now() WHERE id = ${id}`;
    await this.event(id, "owner", "review_resolved", { kept: true });
  }

  /** Remove a lecture that isn't billed: gone from every list (and the hand-log day behind a manual one). */
  async void(id: string): Promise<boolean> {
    const rows = (await this.sql`
      WITH gone AS (UPDATE lectures SET state = 'void', updated_at = now() WHERE id = ${id} AND state IN ('unbilled', 'covered') RETURNING session_log_id)
      SELECT session_log_id FROM gone
    `) as { session_log_id: string | null }[];
    if (rows.length === 0) return false;
    if (rows[0].session_log_id) await this.sql`DELETE FROM session_log WHERE id = ${rows[0].session_log_id}`;
    await this.event(id, "owner", "voided", {});
    return true;
  }

  async event(lectureId: string, actor: string, kind: string, detail: Record<string, unknown>): Promise<void> {
    await this.sql`INSERT INTO lecture_events (lecture_id, actor, kind, detail) VALUES (${lectureId}, ${actor}, ${kind}, ${JSON.stringify(detail)}::jsonb)`;
  }

  private static amountOf(d: Pick<LectureDraft, "rateMinor" | "rateUnit" | "calendarMinutes" | "minutesOverride" | "partySize">): number | null {
    if (d.rateMinor === null || !d.rateUnit) return null;
    const minutes = d.minutesOverride ?? d.calendarMinutes ?? 0;
    return d.rateUnit === "hour" ? Math.round((d.rateMinor * minutes * d.partySize) / 60) : d.rateMinor;
  }

  private static toLecture(r: Row): Lecture {
    return {
      id: r.id,
      clientId: r.client_id,
      clientName: r.client_name,
      source: r.source,
      bookingUid: r.booking_uid,
      sessionLogId: r.session_log_id,
      kind: r.kind,
      course: r.course,
      serviceId: r.service_id,
      groupSize: r.group_size,
      partySize: r.party_size,
      serviceCode: r.service_code,
      serviceName: r.service_name,
      startsAt: new Date(r.starts_at),
      delivery: r.delivery,
      calendarMinutes: r.calendar_minutes,
      minutesOverride: r.minutes_override,
      minutes: r.minutes,
      billing: r.billing,
      billCancelled: r.bill_cancelled,
      rateMinor: r.rate_minor,
      rateUnit: r.rate_unit,
      currency: r.currency,
      rateFrozen: r.rate_frozen,
      amountMinor: r.amount_minor,
      amountCustom: r.amount_custom,
      state: r.state,
      documentId: r.document_id,
      billedMinutes: r.billed_minutes,
      billedDelivery: r.billed_delivery,
      needsReview: r.needs_review,
      note: r.note,
    };
  }
}
