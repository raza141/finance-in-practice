import "server-only";

import { siteConfig } from "@/core/config/site";
import { Database, type Sql } from "@/core/db/Database";
import { EmailHtml } from "@/core/email/EmailHtml";
import { ResendClient } from "@/core/email/ResendClient";
import { AccountabilityRepository } from "@/domains/accountability/server/AccountabilityRepository";
import { StudyProgress } from "@/domains/accountability/services/StudyProgress";
import { StudyReminder } from "@/domains/accountability/services/StudyReminder";
import { MockRepository } from "@/domains/mocks/server/MockRepository";
import { MockNotebook } from "@/domains/mocks/services/MockNotebook";
import { TutorBoard } from "@/domains/accountability/services/TutorBoard";
import { CalComClient, type CalBookingDetail } from "@/domains/booking/server/CalComClient";
import { ClassroomApi } from "@/domains/classroom/server/ClassroomApi";
import { ClassroomSync } from "@/domains/classroom/server/ClassroomSync";
import { ClassFeed } from "@/domains/classroom/services/ClassFeed";
import type { GCourseData } from "@/domains/classroom/types";
import { InvoiceRepository } from "@/domains/invoices/server/InvoiceRepository";
import { DocumentFormat } from "@/domains/invoices/services/DocumentFormat";
import { InvoiceEmails } from "@/domains/invoices/services/InvoiceEmails";
import { InvoiceMath } from "@/domains/invoices/services/InvoiceMath";
import { ZonedCalendar } from "@/domains/booking/services/ZonedCalendar";
import { ClassroomRepository } from "@/domains/students/server/ClassroomRepository";
import { PortalRetention } from "@/domains/students/server/PortalRetention";
import { SettingsRepository } from "@/domains/settings/server/SettingsRepository";
import type { BillingSettings } from "@/domains/settings/types";

import { WhatsAppSchedule } from "../services/WhatsAppSchedule";
import { WhatsAppText, type Signature } from "../services/WhatsAppText";
import type { ClassPostKind, ClassRecipient, OutgoingMessage, WhatsAppLink } from "../types";
import { WhatsAppOutbox } from "./WhatsAppOutbox";

const DAY = 86_400_000;
type Client = { id: string; name: string; phone: string };

/**
 * Finds what should be announced and queues it: confirmed Cal.com bookings and
 * their reminders, issued invoices and receipts, overdue invoices, and new
 * Classroom posts. It reads the current state each time rather than hooking every
 * place a booking or document changes, so a booking confirmed from Cal.com's own
 * email counts too. Only things after the number was first linked (enabled_at)
 * are announced. Each part fails on its own.
 */
export class WhatsAppScanner {
  constructor(
    private readonly sql: Sql,
    private readonly outbox: WhatsAppOutbox,
    private readonly link: WhatsAppLink,
    private readonly origin: string,
    private readonly settings: BillingSettings,
  ) {}

  static async create(link: WhatsAppLink, origin: string): Promise<WhatsAppScanner | null> {
    const sql = Database.sql();
    const outbox = WhatsAppOutbox.fromEnv();
    if (!sql || !outbox || !link.enabledAt) return null;
    return new WhatsAppScanner(sql, outbox, link, origin, await SettingsRepository.load());
  }

  private get sender(): string {
    return this.settings.business.sender;
  }

  private get sign(): Signature {
    return { sender: this.settings.business.sender, business: this.settings.business.name };
  }

  async run(now = new Date()): Promise<Record<string, string>> {
    const parts: [string, () => Promise<number>][] = [
      ["bookings", () => this.bookings(now)],
      ["documents", () => this.documents(now)],
      ["overdue", () => this.overdue(now)],
      ["classroom", () => this.classroom(now)],
      ["study", () => this.study(now)],
      ["digest", () => this.studyDigest(now)],
      ["pruned", () => this.outbox.prune()],
      ["retention", () => this.retention(now)],
    ];
    const result: Record<string, string> = {};
    for (const [name, part] of parts) {
      try {
        result[name] = String(await part());
      } catch (error) {
        console.error(`[whatsapp] ${name} scan failed`, error);
        result[name] = "failed";
      }
    }
    return result;
  }

  private async clientByEmail(email: string): Promise<Client | null> {
    const [row] = (await this.sql`
      SELECT id, name, phone FROM clients WHERE lower(email) = lower(${email}) AND phone <> '' ORDER BY updated_at DESC LIMIT 1
    `) as Client[];
    return row ?? null;
  }

  private static where(b: CalBookingDetail): string | null {
    if (b.meetingUrl) return b.meetingUrl;
    const location = b.location?.trim();
    if (!location || location.startsWith("integrations:")) return null;
    return location;
  }

  /** Confirmed bookings: a confirmation once, and the hour-before reminder. Cancelled ones drop what's queued. */
  async bookings(now: Date): Promise<number> {
    const cal = CalComClient.fromEnv();
    if (!cal) return 0;
    const list = await cal.bookings(new Date(now.getTime() - 2 * 3_600_000).toISOString(), new Date(now.getTime() + 60 * DAY).toISOString());
    let queued = 0;
    for (const b of list) {
      if (b.status.toLowerCase() !== "accepted") {
        await this.outbox.cancelFor(`booking:${b.uid}`);
        continue;
      }
      const start = new Date(b.start);
      if (start <= now) continue;
      const createdAt = new Date(b.createdAt);
      await this.outbox.cancelOtherTimes(`booking:${b.uid}`, `booking:${b.uid}:${b.start}:`);
      for (const attendee of b.attendees) {
        const client = await this.clientByEmail(attendee.email);
        if (!client) continue;
        // Within SCAN_DAYS: an older confirmation's row may have been pruned, and it must not go again.
        if (
          createdAt > this.link.enabledAt! &&
          now.getTime() - createdAt.getTime() < WhatsAppOutbox.SCAN_DAYS * DAY &&
          (await this.outbox.enqueue(this.bookingMessage(b, client, attendee.timeZone, "confirmed"), this.sender))
        )
          queued++;
        for (const plan of WhatsAppText.reminders(start, createdAt)) {
          // Queued ahead so the gateway knows when to wake; that poll scans again first, which drops a cancelled one.
          if (plan.notBefore.getTime() - now.getTime() > WhatsAppSchedule.LOOK_AHEAD_MINUTES * 60_000) continue;
          const message = {
            ...this.bookingMessage(b, client, attendee.timeZone, "reminder"),
            notBefore: plan.notBefore,
            expiresAt: plan.expiresAt,
            quietOk: plan.quietOk,
          };
          if (await this.outbox.enqueue(message, this.sender)) queued++;
        }
      }
    }
    return queued;
  }

  /**
   * One booking's confirmation or hour-before reminder for one student. `manual`: sent from the owner's
   * button, so it has a key of its own (never a duplicate of the automatic one) and goes at any hour.
   */
  private bookingMessage(b: CalBookingDetail, client: Client, timeZone: string, which: "confirmed" | "reminder", manual?: string): OutgoingMessage {
    const start = new Date(b.start);
    // Cal.com's title reads "session between <host> and <student>": name the course instead.
    const title = b.metadata?.course?.trim() || "Your session";
    const where = WhatsAppScanner.where(b);
    // A student session is moved on the portal, where a move waits for the owner's approval; anything
    // else (the free diagnostic) on Cal.com's own page.
    const link = b.eventType?.slug === siteConfig.studentBooking.eventSlug ? WhatsAppText.PORTAL_SESSIONS : WhatsAppText.manageLink(b.uid);
    const body =
      which === "confirmed"
        ? WhatsAppText.bookingConfirmed(client.name, title, start, timeZone, where, link, this.sign, this.settings.whatsapp.booking)
        : WhatsAppText.reminder(client.name, title, start, timeZone, where, link, this.sign, this.settings.whatsapp.reminder);
    const key = which === "confirmed" ? "confirmed" : "r1";
    return {
      dedupeKey: `booking:${b.uid}:${b.start}:${client.id}:${manual ? `${key}:manual:${manual}` : key}`,
      kind: which === "confirmed" ? "booking" : "reminder",
      clientId: client.id,
      phone: client.phone,
      ref: `booking:${b.uid}`,
      body,
      expiresAt: start,
      quietOk: Boolean(manual),
    };
  }

  /** Upcoming confirmed sessions with the students they match, for the owner's "send by hand" buttons. */
  async upcoming(now = new Date()): Promise<{ uid: string; start: Date; title: string; students: { id: string; name: string }[] }[]> {
    const cal = CalComClient.fromEnv();
    if (!cal) return [];
    const list = await cal.bookings(now.toISOString(), new Date(now.getTime() + 30 * DAY).toISOString());
    const out = [];
    for (const b of list) {
      if (b.status.toLowerCase() !== "accepted" || new Date(b.start) <= now) continue;
      const students = [];
      for (const a of b.attendees) {
        const c = await this.clientByEmail(a.email);
        if (c) students.push({ id: c.id, name: c.name });
      }
      if (students.length > 0) out.push({ uid: b.uid, start: new Date(b.start), title: b.metadata?.course?.trim() || "Session", students });
    }
    return out.sort((x, y) => x.start.getTime() - y.start.getTime());
  }

  /** The owner's button: one booking's confirmation or reminder to one of its students, now. */
  async sendBooking(uid: string, clientId: string, which: "confirmed" | "reminder"): Promise<boolean> {
    const cal = CalComClient.fromEnv();
    if (!cal || !/^[A-Za-z0-9_-]{6,64}$/.test(uid)) return false;
    const b = await cal.booking(uid);
    if (b.status.toLowerCase() !== "accepted" || Date.parse(b.start) <= Date.now()) return false;
    for (const attendee of b.attendees) {
      const client = await this.clientByEmail(attendee.email);
      if (client?.id === clientId) return this.outbox.enqueue(this.bookingMessage(b, client, attendee.timeZone, which, String(Date.now())), this.sender);
    }
    return false;
  }

  /** Invoices and receipts issued since WhatsApp was switched on and before the last day's close, each once, with its PDF. */
  async documents(now: Date): Promise<number> {
    const rows = (await this.sql`
      SELECT d.id FROM invoices d
      WHERE d.doc_type IN ('invoice', 'receipt') AND d.status NOT IN ('draft', 'void') AND d.client_id IS NOT NULL
        AND d.sent_at <= ${WhatsAppSchedule.lastClosing(now)}
        AND d.sent_at > ${this.link.enabledAt} AND d.sent_at > now() - make_interval(days => ${WhatsAppOutbox.SCAN_DAYS})
        -- A manual send (doc:<id>:manual:<ts>) counts too, or the scan would send it a second time.
        AND NOT EXISTS (SELECT 1 FROM whatsapp_messages m WHERE m.dedupe_key = 'doc:' || d.id OR m.dedupe_key LIKE 'doc:' || d.id || ':%')
      ORDER BY d.sent_at LIMIT 20
    `) as { id: string }[];
    let queued = 0;
    for (const { id } of rows) if (await this.document(id)) queued++;
    return queued;
  }

  /** One issued invoice or receipt, with its PDF. `manual`: the owner's button (a key of its own, any hour). */
  async document(id: string, manual?: string): Promise<boolean> {
    const doc = await InvoiceRepository.fromEnv()?.byId(id);
    if (!doc?.clientId || (doc.docType !== "invoice" && doc.docType !== "receipt") || doc.status === "draft" || doc.status === "void") return false;
    const client = await this.clientById(doc.clientId);
    const phone = client?.phone || doc.clientPhone;
    if (!client || !phone) return false;
    const url = `${this.origin}/invoice/${doc.token}`;
    return this.outbox.enqueue(
      {
        dedupeKey: manual ? `doc:${doc.id}:manual:${manual}` : `doc:${doc.id}`,
        kind: doc.docType,
        clientId: client.id,
        phone,
        body: InvoiceEmails.whatsappText(doc, url, this.settings),
        ref: `doc:${doc.id}`,
        documentToken: doc.token,
        attachmentName: `${DocumentFormat.filename(doc)}.pdf`,
        quietOk: Boolean(manual),
      },
      this.sender,
    );
  }

  private async clientById(id: string): Promise<Client | null> {
    const [row] = (await this.sql`SELECT id, name, phone FROM clients WHERE id = ${id}`) as Client[];
    return row ?? null;
  }

  /** Everyone's study progress. Reads each student's whole history, so only from the once-a-day jobs below. */
  private async progress(now: Date) {
    return (await new AccountabilityRepository(this.sql).facts(null)).map((f) => StudyProgress.of(f, now));
  }

  /** Portal records past the 24-month promise, from the scans in the 09:00 Dubai hour (the morning check); idempotent, so a repeat is harmless. */
  private async retention(now: Date): Promise<number> {
    if (new ZonedCalendar(WhatsAppText.ZONE).timeOf(now).slice(0, 2) !== "09") return 0;
    return new PortalRetention(this.sql).run();
  }

  /** D5: the evening nudge, from the 20:00 Dubai check, once a day (StudyReminder decides who). */
  async study(now: Date): Promise<number> {
    const dubai = new ZonedCalendar(WhatsAppText.ZONE);
    if (dubai.timeOf(now).slice(0, 2) !== "20" || !(await this.outbox.claimStudyRun("nudge", dubai.today(now)))) return 0;
    const due = (await this.progress(now)).flatMap((p) => {
      const reminder = StudyReminder.of(p, now);
      return reminder ? [{ goal: p.goal, reminder }] : [];
    });
    if (due.length === 0) return 0;
    const rows = (await this.sql`SELECT id, phone FROM clients WHERE id = ANY(${due.map((d) => d.goal.clientId)}::uuid[]) AND phone IS NOT NULL`) as {
      id: string;
      phone: string;
    }[];
    const phones = new Map(rows.map((r) => [r.id, r.phone]));
    // The same wake as the nudge itself: one query for every nudged student's mistakes notebook.
    const books = await new MockRepository(this.sql).notebookRowsOf(due.map((d) => d.goal.clientId));
    let queued = 0;
    for (const { goal, reminder } of due) {
      const phone = phones.get(goal.clientId);
      if (!phone) continue;
      const body = WhatsAppText.personal(WhatsAppText.study(StudyReminder.text(reminder.note, MockNotebook.dueCount(MockNotebook.build(books.get(goal.clientId) ?? []), now)), this.sign), goal.name);
      const message = {
        dedupeKey: `study:${goal.clientId}:${reminder.day}`,
        kind: "study" as const,
        clientId: goal.clientId,
        phone,
        body,
        expiresAt: reminder.expiresAt,
      };
      if (await this.outbox.enqueue(message, this.sender)) queued++;
    }
    return queued;
  }

  /** The owner's morning list of students the tutor page flags, by email from the 09:00 Dubai check, once a day. */
  async studyDigest(now: Date): Promise<number> {
    const dubai = new ZonedCalendar(WhatsAppText.ZONE);
    const to = process.env.EMAIL_REPLY_TO?.trim();
    const resend = ResendClient.fromEnv();
    if (dubai.timeOf(now).slice(0, 2) !== "09" || !to || !resend || !(await this.outbox.claimStudyRun("digest", dubai.today(now)))) return 0;
    const flagged = TutorBoard.rows(await this.progress(now)).filter((r) => r.flags.length > 0);
    if (flagged.length === 0) return 0;
    const lines = flagged.map((r) => `${r.progress.goal.name}: ${r.flags.join(", ")}`);
    const page = `${siteConfig.url}/admin/accountability`;
    const title = `${flagged.length} ${flagged.length === 1 ? "student needs" : "students need"} a check-in`;
    await resend.send(to, {
      subject: title,
      html: EmailHtml.document(
        title,
        EmailHtml.table(flagged.map((r) => [r.progress.goal.name, r.flags.join(", ")])) + EmailHtml.button(page, "Open Accountability"),
      ),
      text: `${lines.join("\n")}\n\n${page}`,
    });
    return flagged.length;
  }

  /** One automatic reminder for an open invoice 5 days past due (issued since WhatsApp was switched on). More only from the button. */
  async overdue(now: Date): Promise<number> {
    const today = new ZonedCalendar(WhatsAppText.ZONE).today(now);
    const rows = (await this.sql`
      SELECT d.id FROM invoices d
      WHERE d.doc_type = 'invoice' AND d.status = 'sent' AND d.client_id IS NOT NULL
        AND d.sent_at > ${this.link.enabledAt} AND d.sent_at < now() - interval '1 day'
        AND d.due_date <= ${ZonedCalendar.addDays(today, -WhatsAppText.OVERDUE_DAYS)}::date
        AND d.due_date > ${ZonedCalendar.addDays(today, -WhatsAppText.OVERDUE_DAYS - WhatsAppOutbox.SCAN_DAYS)}::date
        AND NOT EXISTS (SELECT 1 FROM whatsapp_messages m WHERE m.dedupe_key = 'overdue:' || d.id || ':auto')
      LIMIT 20
    `) as { id: string }[];
    let queued = 0;
    for (const { id } of rows) if (await this.remind(id, "auto")) queued++;
    return queued;
  }

  /** Queues an overdue reminder for one invoice. `key` "auto" for the automatic one, a timestamp for the button. */
  async remind(invoiceId: string, key: string): Promise<boolean> {
    const doc = await InvoiceRepository.fromEnv()?.byId(invoiceId);
    if (!doc?.clientId || doc.docType !== "invoice" || doc.status !== "sent" || !doc.number) return false;
    const balance = doc.totalMinor - doc.paidMinor - doc.creditedMinor;
    if (balance <= 0) return false;
    const client = await this.clientById(doc.clientId);
    const phone = client?.phone || doc.clientPhone;
    if (!client || !phone) return false;
    const url = `${this.origin}/invoice/${doc.token}`;
    return this.outbox.enqueue(
      {
        dedupeKey: `overdue:${doc.id}:${key}`,
        kind: "overdue",
        clientId: client.id,
        phone,
        body: WhatsAppText.overdue(
          client.name,
          doc.number,
          InvoiceMath.money(balance, doc.currency),
          doc.dueDate,
          url,
          this.sign,
          this.settings.whatsapp.overdue,
        ),
        ref: `doc:${doc.id}`,
        documentToken: doc.token,
        attachmentName: `${DocumentFormat.filename(doc)}.pdf`,
      },
      this.sender,
    );
  }

  /**
   * New Classroom posts. A private class (one student, from private_classrooms)
   * sends at once; any other class (course or batch) waits in admin for the owner
   * to choose who gets it, with whoever Classroom assigned it to pre-ticked.
   * Only posts from the last 3 days and after WhatsApp was switched on.
   */
  async classroom(now: Date): Promise<number> {
    if (!(await ClassroomSync.isConnected())) return 0;
    const api = await ClassroomApi.fromEnv();
    const repo = ClassroomRepository.fromEnv();
    if (!api || !repo) return 0;
    const since = Math.max(this.link.enabledAt!.getTime(), now.getTime() - 3 * DAY);
    const [courses, links, privates] = await Promise.all([
      api.courses(),
      repo.allLinks(),
      this.sql`SELECT p.url, c.id, c.name, c.phone FROM private_classrooms p JOIN clients c ON c.id = p.client_id` as Promise<unknown> as Promise<
        { url: string; id: string; name: string; phone: string }[]
      >,
    ]);
    let found = 0;
    for (const course of courses) {
      const data = await api.courseData(course.id);
      const posts = WhatsAppScanner.posts(data).filter((p) => Date.parse(p.postedAt) > since);
      if (posts.length === 0) continue;
      const known = new Set(
        ((await this.sql`SELECT item_id FROM whatsapp_class_posts WHERE item_id = ANY(${posts.map((p) => p.id)}::text[])`) as { item_id: string }[]).map(
          (r) => r.item_id,
        ),
      );
      const fresh = posts.filter((p) => !known.has(p.id));
      if (fresh.length === 0) continue;
      const owner = privates.find((p) => ClassFeed.match(p.url, [course]));
      const classTitle = links.find((l) => ClassFeed.match(l.url, [course]))?.title ?? course.name;
      const roster = owner ? Object.assign([], { unmatched: 0 }) : await this.roster(api, course.id);
      for (const post of fresh) {
        const recipients: ClassRecipient[] = owner
          ? []
          : roster.map((r) => ({ ...r, assigned: post.assigneeMode !== "INDIVIDUAL_STUDENTS" || (post.studentIds ?? []).includes(r.userId) }));
        const inserted = await this.sql`
          INSERT INTO whatsapp_class_posts (item_id, course_id, class_title, kind, title, link, due_at, recipients, unmatched, status, posted_at)
          VALUES (${post.id}, ${course.id}, ${classTitle.slice(0, 300)}, ${post.kind}, ${post.title.slice(0, 300)}, ${post.link?.slice(0, 500) ?? null},
                  ${post.dueAt}, ${JSON.stringify(recipients)}::jsonb, ${roster.unmatched}, ${owner ? "auto" : "pending"}, ${post.postedAt})
          ON CONFLICT (item_id) DO NOTHING RETURNING 1
        `;
        if (inserted.length === 0) continue;
        found++;
        if (owner?.phone) {
          await this.outbox.enqueue(
            {
              dedupeKey: `class:${post.id}:${owner.id}`,
              kind: "class",
              clientId: owner.id,
              phone: owner.phone,
              body: WhatsAppText.personal(
                WhatsAppText.classPost(post.kind, classTitle, post.title, post.dueAt, post.link, this.sign, this.settings.whatsapp.class),
                owner.name,
              ),
              ref: `class:${post.id}`,
            },
            this.sender,
          );
        }
      }
    }
    return found;
  }

  /** The class's students matched to clients (by Classroom email, else portal email). */
  private async roster(api: ClassroomApi, courseId: string): Promise<Omit<ClassRecipient, "assigned">[] & { unmatched: number }> {
    const students = await api.students(courseId);
    const emails = students.flatMap((s) => (s.profile?.emailAddress ? [s.profile.emailAddress.toLowerCase()] : []));
    const clients = (await this.sql`
      SELECT id, name, lower(coalesce(classroom_email, email)) AS key, lower(email) AS email FROM clients
      WHERE lower(coalesce(classroom_email, email)) = ANY(${emails}::text[]) OR lower(email) = ANY(${emails}::text[])
    `) as { id: string; name: string; key: string; email: string }[];
    const matched = students.flatMap((s) => {
      const email = s.profile?.emailAddress?.toLowerCase();
      const client = email ? (clients.find((c) => c.key === email) ?? clients.find((c) => c.email === email)) : undefined;
      return client ? [{ clientId: client.id, name: client.name, userId: s.userId }] : [];
    });
    return Object.assign(matched, { unmatched: students.length - matched.length });
  }

  /** Work, materials and announcements as postable items. Work under a topic with "mock" in its name is a mock exam. */
  static posts(data: GCourseData): {
    id: string;
    kind: ClassPostKind;
    title: string;
    link: string | null;
    dueAt: Date | null;
    postedAt: string;
    assigneeMode?: string;
    studentIds?: string[];
  }[] {
    const mockTopics = new Set(data.topics.filter((t) => /mock/i.test(t.name)).map((t) => t.topicId));
    const common = (x: (typeof data.work)[number] | (typeof data.materials)[number] | (typeof data.announcements)[number]) => ({
      id: x.id,
      link: x.alternateLink ?? null,
      postedAt: x.creationTime ?? new Date(0).toISOString(),
      assigneeMode: x.assigneeMode,
      studentIds: x.individualStudentsOptions?.studentIds,
    });
    return [
      ...data.work.map((w) => ({
        ...common(w),
        kind: (w.topicId && mockTopics.has(w.topicId) ? "mock" : "assignment") as ClassPostKind,
        title: w.title,
        dueAt: w.dueDate
          ? new Date(
              Date.UTC(w.dueDate.year, w.dueDate.month - 1, w.dueDate.day, w.dueTime ? (w.dueTime.hours ?? 0) : 23, w.dueTime ? (w.dueTime.minutes ?? 0) : 59),
            )
          : null,
      })),
      ...data.materials.map((m) => ({ ...common(m), kind: "material" as ClassPostKind, title: m.title, dueAt: null })),
      ...data.announcements.map((a) => ({
        ...common(a),
        kind: "announcement" as ClassPostKind,
        title: (a.text ?? "").split("\n")[0].slice(0, 120) || "Announcement",
        dueAt: null,
      })),
    ];
  }
}
