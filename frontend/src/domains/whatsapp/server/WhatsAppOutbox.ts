import "server-only";

import { Database, type Sql } from "@/core/db/Database";

import { StatementRepository } from "@/domains/accounting/server/StatementRepository";
import { Ledger } from "@/domains/invoices/services/Ledger";
import { StatementLink } from "@/domains/invoices/services/StatementLink";
import { SettingsRepository } from "@/domains/settings/server/SettingsRepository";

import { type ChoiceGroup, WhatsAppChoices } from "../services/WhatsAppChoices";
import { WhatsAppText } from "../services/WhatsAppText";
import type {
  GatewayMessage,
  GatewayReport,
  MessageRow,
  OutgoingMessage,
  Recipient,
  WhatsAppLink,
} from "../types";

/** A student a message can go to; the phone never leaves the server (`Recipient` is what the browser gets). */
export type Reachable = Recipient & { phone: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type LinkRow = {
  state: WhatsAppLink["state"];
  state_since: Date;
  phone: string | null;
  command: WhatsAppLink["command"];
  pairing_qr: string | null;
  test_phone: string | null;
  live: boolean;
  gateway_on: boolean;
  enabled_at: Date | null;
  last_seen_at: Date | null;
  last_scan_at: Date | null;
  seen_minutes: number | null;
};

/**
 * The WhatsApp outbox (044_whatsapp) and the gateway's link state. Queuing is
 * idempotent (dedupe_key), so scanning the same booking twice queues one message.
 * A message is claimed once: a claim with no result is marked "unknown", never resent.
 */
export class WhatsAppOutbox {
  /** Messages handed to the gateway per poll. */
  static readonly BATCH = 5;
  /** A claim older than this with no result: the gateway died mid-send. */
  static readonly CLAIM_MINUTES = 10;

  constructor(private readonly sql: Sql) {}

  static fromEnv(): WhatsAppOutbox | null {
    const sql = Database.sql();
    return sql ? new WhatsAppOutbox(sql) : null;
  }

  async link(): Promise<WhatsAppLink> {
    const [row] = (await this
      .sql`SELECT *, floor(extract(epoch FROM now() - last_seen_at) / 60)::int AS seen_minutes FROM whatsapp_link WHERE id = 1`) as LinkRow[];
    return {
      state: row.state,
      stateSince: row.state_since,
      phone: row.phone,
      command: row.command,
      pairingQr: row.pairing_qr,
      testPhone: row.test_phone,
      live: row.live,
      gatewayOn: row.gateway_on,
      enabledAt: row.enabled_at,
      lastSeenAt: row.last_seen_at,
      lastScanAt: row.last_scan_at,
      seenMinutes: row.seen_minutes,
    };
  }

  /**
   * Queues a message, plus the client's "save this number" intro first when this
   * phone hasn't had one. Only students who joined after the number was first linked get the intro. Nothing for a client who replied STOP or has no usable
   * number. Returns false when nothing was queued.
   */
  async enqueue(message: OutgoingMessage, sender: string): Promise<boolean> {
    const phone = WhatsAppText.phone(message.phone);
    if (!phone || !UUID.test(message.clientId)) return false;
    // known: a student from before the number was first linked, who already talks to the business on it.
    const [client] = (await this.sql`
      SELECT c.name, c.whatsapp_intro_phone, c.whatsapp_off, c.whatsapp_muted, coalesce(c.created_at < l.enabled_at, true) AS known
      FROM clients c LEFT JOIN whatsapp_link l ON l.id = 1 WHERE c.id = ${message.clientId}
    `) as {
      name: string;
      whatsapp_intro_phone: string | null;
      whatsapp_off: boolean;
      whatsapp_muted: string[];
      known: boolean;
    }[];
    if (
      !client ||
      client.whatsapp_off ||
      WhatsAppChoices.muted(message.kind, client.whatsapp_muted)
    )
      return false;
    const queued = await this.insert({ ...message, phone });
    // Only with a message actually queued (claim sends the intro first): the scan re-offers the same booking on
    // every poll, and in test mode the intro never marks the student introduced, so it would go out each time.
    if (
      queued &&
      client.whatsapp_intro_phone !== phone &&
      message.kind !== "intro" &&
      message.kind !== "number"
    ) {
      if (client.known) {
        // No "save this number" for them: they're marked introduced (which lets their messages go out) instead.
        await this
          .sql`UPDATE clients SET whatsapp_intro_phone = ${phone} WHERE id = ${message.clientId}`;
        await this
          .sql`UPDATE whatsapp_messages SET status = 'cancelled' WHERE client_id = ${message.clientId} AND kind = 'intro' AND status = 'queued'`;
        return queued;
      }
      await this.insert(
        {
          dedupeKey: `intro:${message.clientId}:${phone}`,
          kind: "intro",
          clientId: message.clientId,
          phone,
          body: WhatsAppText.intro(client.name, sender),
        },
        true,
      );
    }
    return queued;
  }

  /** `requeue`: an intro that expired or was cancelled is queued again, or the client's messages would wait on it forever. */
  private async insert(m: OutgoingMessage, requeue = false): Promise<boolean> {
    const rows = await this.sql`
      INSERT INTO whatsapp_messages (dedupe_key, kind, client_id, phone, body, ref, document_token, attachment_name, not_before, expires_at, quiet_ok)
      VALUES (${m.dedupeKey}, ${m.kind}, ${m.clientId}, ${m.phone}, ${m.body.slice(0, 4000)}, ${m.ref ?? null}, ${m.documentToken ?? null},
              ${m.attachmentName?.slice(0, 160) ?? null}, ${m.notBefore ?? new Date()}, ${m.expiresAt ?? null}, ${m.quietOk ?? false})
      ON CONFLICT (dedupe_key) DO UPDATE SET status = 'queued', error = NULL, created_at = now(), not_before = now(), expires_at = NULL, claimed_at = NULL
        WHERE ${requeue} AND whatsapp_messages.status IN ('expired', 'cancelled')
      RETURNING id
    `;
    return rows.length > 0;
  }

  /**
   * Retention: sent messages go after 14 days, failed / unknown / cancelled / expired after 30 (room to debug).
   * Queued and sending are never touched. The chat itself stays on the phone. The scans only look back
   * {@link WhatsAppOutbox.SCAN_DAYS} days, so a deleted row can never be re-sent as "new".
   */
  async prune(): Promise<number> {
    const rows = await this.sql`
      DELETE FROM whatsapp_messages
      WHERE (status = 'sent' AND created_at < now() - interval '14 days')
         OR (status IN ('failed', 'unknown', 'cancelled', 'expired') AND created_at < now() - interval '30 days')
      RETURNING 1
    `;
    return rows.length;
  }

  /** How far back the automatic scans look; must stay below the 14-day retention above. */
  static readonly SCAN_DAYS = 7;

  /** Is this event's message already queued (or sent)? */
  async has(dedupeKey: string): Promise<boolean> {
    return (
      (
        (await this
          .sql`SELECT 1 FROM whatsapp_messages WHERE dedupe_key = ${dedupeKey}`) as unknown[]
      ).length > 0
    );
  }

  /** Queued messages about something that no longer happens (a cancelled booking). */
  async cancelFor(ref: string): Promise<void> {
    await this
      .sql`UPDATE whatsapp_messages SET status = 'cancelled' WHERE ref = ${ref} AND status = 'queued'`;
  }

  /** A moved booking: queued messages for its old time are dropped (keys carry the start time). */
  async cancelOtherTimes(ref: string, currentPrefix: string): Promise<void> {
    await this.sql`
      UPDATE whatsapp_messages SET status = 'cancelled'
      WHERE ref = ${ref} AND status = 'queued' AND left(dedupe_key, ${currentPrefix.length}) <> ${currentPrefix}
    `;
  }

  /** Records the gateway's heartbeat and what it reports. Returns the state as it was before. */
  async heartbeat(report: GatewayReport): Promise<WhatsAppLink> {
    const before = await this.link();
    const phone =
      report.state === "connected" &&
      report.phone &&
      /^[0-9]{8,15}$/.test(report.phone)
        ? report.phone
        : null;
    await this.sql`
      UPDATE whatsapp_link SET
        state = ${report.state},
        state_since = CASE WHEN state = ${report.state} THEN state_since ELSE now() END,
        pairing_qr = ${report.state === "pairing" ? (report.qr?.slice(0, 1000) ?? null) : null},
        phone = coalesce(${phone}, phone),
        enabled_at = CASE WHEN ${phone}::text IS NOT NULL THEN coalesce(enabled_at, now()) ELSE enabled_at END,
        -- The command is done once the gateway shows its result.
        command = CASE
          -- A link while connected is a switch: done once the gateway reconnects (state is the old value here).
          WHEN command = 'link' AND (${report.expired} OR (${report.state} = 'connected' AND state <> 'connected')) THEN NULL
          WHEN command = 'unlink' AND ${report.state} IN ('logged_out', 'offline') THEN NULL
          ELSE command END,
        last_seen_at = now(), updated_at = now()
      WHERE id = 1
    `;
    // phone stays after a logout: it is the "old number" when the next one links.
    return before;
  }

  /** Takes the scan turn when the last scan is older than `minutes` (one caller wins). */
  async claimScan(minutes: number): Promise<boolean> {
    const rows = await this.sql`
      UPDATE whatsapp_link SET last_scan_at = now()
      WHERE id = 1 AND enabled_at IS NOT NULL AND (last_scan_at IS NULL OR last_scan_at < now() - make_interval(mins => ${minutes}))
      RETURNING 1
    `;
    return rows.length > 0;
  }

  /** A reminder is ready to go: scan again first, in case its session was cancelled or moved. */
  async reminderDue(): Promise<boolean> {
    const rows = await this
      .sql`SELECT 1 FROM whatsapp_messages WHERE status = 'queued' AND kind = 'reminder' AND not_before <= now() LIMIT 1`;
    return rows.length > 0;
  }

  /**
   * The earliest queued message that wasn't due yet at `since` (when the poll began). What was already due and
   * still waits (quiet hours, no intro yet) is left out: counting it would have the gateway polling non-stop.
   */
  async nextDue(since: Date): Promise<Date | null> {
    const [row] = (await this
      .sql`SELECT min(not_before) AS due FROM whatsapp_messages WHERE status = 'queued' AND not_before > ${since}`) as {
      due: Date | null;
    }[];
    return row?.due ?? null;
  }

  async applyResults(
    results: GatewayReport["results"],
    live: boolean,
  ): Promise<void> {
    for (const r of results) {
      if (!UUID.test(r.id)) continue;
      if (r.ok) {
        const [row] = (await this.sql`
          UPDATE whatsapp_messages SET status = 'sent', sent_at = now(), error = NULL, sent_to = ${r.sentTo?.slice(0, 15) ?? null}
          WHERE id = ${r.id} AND status = 'sending' RETURNING kind, client_id, phone
        `) as { kind: string; client_id: string; phone: string }[];
        if (row && (row.kind === "intro" || row.kind === "number")) {
          // Only a live intro counts. In test mode it went to the owner: free its key so the real one is sent once live.
          if (live)
            await this
              .sql`UPDATE clients SET whatsapp_intro_phone = ${row.phone} WHERE id = ${row.client_id}`;
          else
            await this
              .sql`UPDATE whatsapp_messages SET dedupe_key = 'test:' || id || ':' || dedupe_key WHERE id = ${r.id}`;
        }
      } else {
        await this.sql`
          UPDATE whatsapp_messages SET status = 'failed', error = ${(r.error ?? "Failed").slice(0, 300)}
          WHERE id = ${r.id} AND status = 'sending'
        `;
      }
    }
  }

  /**
   * Hands the gateway the next messages. Live: to the student, intro first, and
   * nothing else until their intro went out. Test mode: everything goes to the
   * owner's test number, marked with who it was for. Quiet hours hold all but
   * quietOk messages; stale ones expire instead of going out late.
   */
  async claim(
    link: WhatsAppLink,
    origin: string,
    now = new Date(),
  ): Promise<GatewayMessage[]> {
    await this.sql`
      UPDATE whatsapp_messages SET status = 'expired'
      WHERE status = 'queued' AND (expires_at < now() OR created_at < now() - interval '7 days')
    `;
    await this.sql`
      UPDATE whatsapp_messages SET status = 'unknown', error = 'No result from the gateway: it may or may not have been sent.'
      WHERE status = 'sending' AND claimed_at < now() - make_interval(mins => ${WhatsAppOutbox.CLAIM_MINUTES})
    `;
    // A document can change while its message waits (quiet hours): never send a voided one, nor chase a paid invoice.
    await this.sql`
      UPDATE whatsapp_messages m SET status = 'cancelled', error = 'The document was voided or paid before this went out.'
      FROM invoices d
      WHERE m.status = 'queued' AND m.ref = 'doc:' || d.id AND (d.status = 'void' OR (m.kind = 'overdue' AND d.status <> 'sent'))
    `;
    await this.cancelStaleStatements();
    const test = link.live ? null : link.testPhone;
    if (link.state !== "connected" || !link.gatewayOn || (!link.live && !test))
      return [];
    const quiet = WhatsAppText.isQuiet(now);
    const rows = (await this.sql`
      WITH next AS (
        SELECT m.id FROM whatsapp_messages m JOIN clients c ON c.id = m.client_id
        WHERE m.status = 'queued' AND m.not_before <= now() AND NOT c.whatsapp_off
          AND (NOT ${quiet} OR m.quiet_ok)
          AND (${test}::text IS NOT NULL OR m.kind IN ('intro', 'number') OR c.whatsapp_intro_phone = m.phone)
        ORDER BY (m.kind IN ('intro', 'number')) DESC, m.created_at
        LIMIT ${WhatsAppOutbox.BATCH}
        FOR UPDATE OF m SKIP LOCKED
      )
      UPDATE whatsapp_messages m SET status = 'sending', claimed_at = now()
      FROM next, clients c WHERE m.id = next.id AND c.id = m.client_id
      RETURNING m.id, m.phone, m.body, m.ref, m.document_token, m.attachment_name, c.name
    `) as {
      id: string;
      phone: string;
      body: string;
      ref: string | null;
      document_token: string | null;
      attachment_name: string | null;
      name: string;
    }[];
    return rows.map((r) => {
      const pdfUrl = WhatsAppOutbox.pdfUrl(origin, r.ref, r.document_token);
      return {
        id: r.id,
        to: test ?? r.phone,
        text: test ? `[TEST: for ${r.name}, +${r.phone}]\n\n${r.body}` : r.body,
        pdfUrl,
        fileName: pdfUrl ? (r.attachment_name ?? "document.pdf") : null,
      };
    });
  }

  /** The total is written when queued, the PDF drawn when sent: cancel a statement whose balance has moved in between. */
  private async cancelStaleStatements(): Promise<void> {
    const rows = (await this.sql`
      SELECT id, ref, body FROM whatsapp_messages WHERE status = 'queued' AND ref LIKE 'statement:%'
    `) as { id: string; ref: string; body: string }[];
    for (const row of rows) {
      const [, clientId, from, to] = row.ref.split(":");
      const owed = Ledger.owed(
        await StatementRepository.entries(clientId),
        from || null,
        to,
      );
      if (owed && row.body.includes(`balance is ${owed}.`)) continue;
      await this.sql`
        UPDATE whatsapp_messages SET status = 'cancelled', error = 'The balance changed before this went out.'
        WHERE id = ${row.id} AND status = 'queued'
      `;
    }
  }

  /** The page the gateway prints and attaches: an invoice by its token, or a statement (ref "statement:id:from:to") by a link signed now. */
  private static pdfUrl(
    origin: string,
    ref: string | null,
    documentToken: string | null,
  ): string | null {
    if (documentToken) return `${origin}/invoice/${documentToken}`;
    const secret = process.env.WHATSAPP_GATEWAY_SECRET?.trim();
    const [type, clientId, from, to] = ref?.split(":") ?? [];
    return type === "statement" && secret
      ? `${origin}/statement/${StatementLink.token({ clientId, from, to }, secret)}`
      : null;
  }

  /** A STOP or START reply from a student's number. */
  async optOut(phone: string, off: boolean): Promise<void> {
    const clients = (await this
      .sql`SELECT id, phone FROM clients WHERE phone <> ''`) as {
      id: string;
      phone: string;
    }[];
    const ids = clients
      .filter((c) => WhatsAppText.phone(c.phone) === phone)
      .map((c) => c.id);
    if (ids.length === 0) return;
    await this
      .sql`UPDATE clients SET whatsapp_off = ${off} WHERE id = ANY(${ids}::uuid[])`;
    if (off)
      await this
        .sql`UPDATE whatsapp_messages SET status = 'cancelled' WHERE client_id = ANY(${ids}::uuid[]) AND status = 'queued'`;
  }

  /** The groups a student turned off in the portal. */
  async muted(clientId: string): Promise<ChoiceGroup[]> {
    const [row] = (await this
      .sql`SELECT whatsapp_muted FROM clients WHERE id = ${clientId}`) as {
      whatsapp_muted: ChoiceGroup[];
    }[];
    return row?.whatsapp_muted ?? [];
  }

  /** Saves the student's choice and drops what's already queued in the groups they turned off. */
  async setMuted(
    clientId: string,
    muted: readonly ChoiceGroup[],
  ): Promise<void> {
    await this
      .sql`UPDATE clients SET whatsapp_muted = ${muted as ChoiceGroup[]}::text[] WHERE id = ${clientId}`;
    const kinds = WhatsAppChoices.kindsOf(muted);
    if (kinds.length)
      await this
        .sql`UPDATE whatsapp_messages SET status = 'cancelled' WHERE client_id = ${clientId} AND status = 'queued' AND kind = ANY(${kinds}::text[])`;
  }

  /** Clients who have had the intro on their current number (they get "new number" messages). */
  async introduced(): Promise<
    { id: string; name: string; email: string; phone: string }[]
  > {
    return (await this.sql`
      SELECT id, name, email, phone FROM clients WHERE whatsapp_intro_phone IS NOT NULL AND NOT whatsapp_off AND phone <> ''
    `) as { id: string; name: string; email: string; phone: string }[];
  }

  /** Claims today's run of a once-a-day study job (078): true for the first caller on that Dubai day only. */
  async claimStudyRun(job: "nudge" | "digest", day: string): Promise<boolean> {
    const rows =
      job === "nudge"
        ? await this
            .sql`UPDATE whatsapp_link SET study_nudge_on = ${day}::date WHERE id = 1 AND study_nudge_on IS DISTINCT FROM ${day}::date RETURNING 1`
        : await this
            .sql`UPDATE whatsapp_link SET study_digest_on = ${day}::date WHERE id = 1 AND study_digest_on IS DISTINCT FROM ${day}::date RETURNING 1`;
    return rows.length > 0;
  }

  async markAlerted(): Promise<boolean> {
    const rows = await this.sql`
      UPDATE whatsapp_link SET alerted_at = now()
      WHERE id = 1 AND (alerted_at IS NULL OR alerted_at < state_since) RETURNING 1
    `;
    return rows.length > 0;
  }

  // Owner actions.

  async requestLink(): Promise<void> {
    await this
      .sql`UPDATE whatsapp_link SET command = 'link', pairing_qr = NULL, gateway_on = true, updated_at = now() WHERE id = 1`;
  }

  async requestUnlink(): Promise<void> {
    await this
      .sql`UPDATE whatsapp_link SET command = 'unlink', pairing_qr = NULL, updated_at = now() WHERE id = 1`;
  }

  /** Off also drops a pending link, so the gateway doesn't go back to showing QR codes when switched on. */
  async setGatewayOn(on: boolean): Promise<void> {
    await this.sql`
      UPDATE whatsapp_link SET gateway_on = ${on},
        command = CASE WHEN ${on} OR command <> 'link' THEN command END,
        updated_at = now()
      WHERE id = 1
    `;
  }

  async setMode(live: boolean, testPhone: string | null): Promise<void> {
    await this
      .sql`UPDATE whatsapp_link SET live = ${live}, test_phone = ${testPhone}, updated_at = now() WHERE id = 1`;
  }

  async recent(limit = 60): Promise<MessageRow[]> {
    const rows = (await this.sql`
      SELECT m.id, m.kind, m.client_id, c.name AS client_name, m.phone, m.body, m.status, m.error, m.sent_to, m.not_before, m.created_at, m.sent_at
      FROM whatsapp_messages m JOIN clients c ON c.id = m.client_id
      ORDER BY m.created_at DESC LIMIT ${limit}
    `) as Record<string, unknown>[];
    return rows.map((r) => ({
      id: r.id as string,
      kind: r.kind as MessageRow["kind"],
      clientId: r.client_id as string,
      clientName: r.client_name as string,
      phone: r.phone as string,
      body: r.body as string,
      status: r.status as MessageRow["status"],
      error: r.error as string | null,
      sentTo: r.sent_to as string | null,
      notBefore: r.not_before as Date,
      createdAt: r.created_at as Date,
      sentAt: r.sent_at as Date | null,
    }));
  }

  /** Failed or unknown -> queued again (the owner decided it is safe to resend). */
  async retry(id: string): Promise<void> {
    if (!UUID.test(id)) return;
    await this.sql`
      UPDATE whatsapp_messages SET status = 'queued', error = NULL, claimed_at = NULL, created_at = now(), expires_at = NULL, not_before = now()
      WHERE id = ${id} AND status IN ('failed', 'unknown', 'expired')
    `;
  }

  /**
   * Sends a message that went out (or was cancelled) once more, as a new row so the first stays in the
   * history. It keeps its kind and document, so a voided invoice is still never sent. Owner's action: may go in quiet hours.
   */
  async resend(id: string): Promise<void> {
    if (!UUID.test(id)) return;
    await this.sql`
      INSERT INTO whatsapp_messages (dedupe_key, kind, client_id, phone, body, ref, document_token, attachment_name, quiet_ok)
      SELECT 'resend:' || gen_random_uuid() || ':' || left(dedupe_key, 150), kind, client_id, phone, body, ref, document_token, attachment_name, true
      FROM whatsapp_messages WHERE id = ${id} AND status IN ('sent', 'cancelled')
    `;
  }

  /**
   * "You now have access to …" to each student given a mock or a product. Nothing before WhatsApp was
   * first linked. `key` makes a repeat of the same save queue nothing. `quietOk`: the owner sent it by hand.
   * Returns how many were queued. Never throws: giving access must not fail on WhatsApp.
   */
  async mockGiven(
    clientIds: readonly string[],
    what: string,
    from: Date | null,
    key: string,
    quietOk = false,
  ): Promise<number> {
    let queued = 0;
    try {
      if (clientIds.length === 0 || !(await this.link()).enabledAt) return 0;
      const { business, whatsapp } = await SettingsRepository.load();
      const sign = { sender: business.sender, business: business.name };
      const clients = (await this
        .sql`SELECT id, name, phone FROM clients WHERE id = ANY(${clientIds as string[]}::uuid[]) AND phone <> ''`) as {
        id: string;
        name: string;
        phone: string;
      }[];
      for (const c of clients) {
        const ok = await this.enqueue(
          {
            dedupeKey: `mock:${key}:${c.id}`.slice(0, 200),
            kind: "mock",
            clientId: c.id,
            phone: c.phone,
            body: WhatsAppText.mockGiven(
              c.name,
              what,
              from,
              sign,
              whatsapp.mock,
            ),
            quietOk,
          },
          business.sender,
        );
        if (ok) queued++;
      }
    } catch (error) {
      console.error("[whatsapp] mock message not queued", error);
    }
    return queued;
  }

  /** A portal session request the owner declined. Best effort: never throws. */
  async requestDeclined(
    clientId: string,
    requestId: string,
    start: Date,
    timeZone: string,
    reason: string,
  ): Promise<boolean> {
    try {
      if (!(await this.link()).enabledAt) return false;
      const { business, whatsapp } = await SettingsRepository.load();
      const [c] = (await this
        .sql`SELECT id, name, phone FROM clients WHERE id = ${clientId} AND phone <> ''`) as {
        id: string;
        name: string;
        phone: string;
      }[];
      if (!c) return false;
      return await this.enqueue(
        {
          dedupeKey: `request:${requestId}:declined`,
          kind: "booking",
          clientId: c.id,
          phone: c.phone,
          ref: `request:${requestId}`,
          body: WhatsAppText.requestDeclined(
            c.name,
            start,
            timeZone,
            reason,
            { sender: business.sender, business: business.name },
            whatsapp.declined,
          ),
        },
        business.sender,
      );
    } catch (error) {
      console.error("[whatsapp] declined message not queued", error);
      return false;
    }
  }

  /** Clients a message can go to: a phone number, and they haven't replied STOP. */
  async reachable(): Promise<Reachable[]> {
    return (await this.sql`
      SELECT c.id, c.name, c.phone, c.courses,
        coalesce(array_agg(b.course || ' · ' || b.label ORDER BY b.course) FILTER (WHERE b.client_id IS NOT NULL), '{}') AS batches
      FROM clients c LEFT JOIN client_batches b ON b.client_id = c.id
      WHERE c.phone <> '' AND NOT c.whatsapp_off
      GROUP BY c.id ORDER BY lower(c.name)
    `) as Reachable[];
  }

  async cancel(id: string): Promise<void> {
    if (!UUID.test(id)) return;
    await this
      .sql`UPDATE whatsapp_messages SET status = 'cancelled' WHERE id = ${id} AND status = 'queued'`;
  }

  async optedOut(): Promise<{ id: string; name: string }[]> {
    return (await this
      .sql`SELECT id, name FROM clients WHERE whatsapp_off ORDER BY name`) as {
      id: string;
      name: string;
    }[];
  }
}
