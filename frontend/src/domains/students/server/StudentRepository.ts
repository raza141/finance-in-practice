import "server-only";

import { PortalCache } from "@/core/cache/PortalCache";
import { Database, type Sql } from "@/core/db/Database";
import { ZonedCalendar } from "@/domains/booking/services/ZonedCalendar";
import { InvoiceContract } from "@/domains/invoices/services/InvoiceContract";
import { PackageRepository } from "@/domains/packages/server/PackageRepository";
import type { Package } from "@/domains/packages/types";

import { Batches } from "../services/Batches";
import type { RegistrationInput, Student } from "../types";

type StudentRow = Student;

/**
 * Enrolled students = clients with at least one course (migration 014), and
 * their sign-in sessions (035_student_sessions). Website diagnostic bookings
 * also create clients, but with no courses, so they can't sign in.
 */
export class StudentRepository {
  constructor(private readonly sql: Sql) {}

  static fromEnv(): StudentRepository | null {
    const sql = Database.sql();
    return sql ? new StudentRepository(sql) : null;
  }

  /** Any client row with this email and a course: a diagnostic-only duplicate row must not hide the enrolled one. */
  async enrolledByEmail(email: string): Promise<Student | null> {
    const [row] = (await this.sql`
      SELECT id, name, email,
        client_live_courses(id) AS courses,
        client_ended_batches(clients.id) AS ended
      FROM clients
      WHERE lower(email) = ${email.trim().toLowerCase()} AND cardinality(courses) > 0
      ORDER BY updated_at DESC
      LIMIT 1
    `) as StudentRow[];
    return row ?? null;
  }

  /** The enrolled row with this email that has a password (a duplicate row without one must not hide it). */
  async passwordByEmail(email: string): Promise<{ id: string; hash: string } | null> {
    const [row] = (await this.sql`
      SELECT id, password_hash AS hash FROM clients
      WHERE lower(email) = ${email.trim().toLowerCase()} AND cardinality(courses) > 0 AND password_hash IS NOT NULL
      ORDER BY updated_at DESC
      LIMIT 1
    `) as { id: string; hash: string }[];
    return row ?? null;
  }

  /** Saves the password and signs out every other device (`keepTokenHash` = this one). */
  async setPassword(clientId: string, hash: string, keepTokenHash: string): Promise<void> {
    const [, gone] = (await this.sql.transaction([
      this.sql`UPDATE clients SET password_hash = ${hash} WHERE id = ${clientId}`,
      this.sql`DELETE FROM student_sessions WHERE client_id = ${clientId} AND token_hash <> ${keepTokenHash} RETURNING token_hash`,
    ])) as [unknown, { token_hash: string }[]];
    PortalCache.forgetSessions(gone.map((r) => r.token_hash));
  }

  /** What a student may book: their own courses first, then every published course (title order). */
  async bookableCourses(student: Student): Promise<string[]> {
    const rows = (await this.sql`SELECT title FROM courses WHERE is_active ORDER BY title`) as { title: string }[];
    return [...new Set([...student.courses, ...rows.map((r) => r.title)])];
  }

  /**
   * Self-service join, only after Google proved the email: adds the course to
   * the client with that email (filling a missing name or phone), or creates the
   * client. Either way the client shows as new in admin (seen_at NULL). `added`:
   * false when they already had that course (a repeat click on an email link).
   * Their sitting is saved too; a repeat join only replaces "Not sure yet".
   */
  async join(input: RegistrationInput): Promise<{ id: string; added: boolean; package: Package | null }> {
    const result = await this.enrol(input);
    // The form requires the terms box (RegistrationContract): record the live version they accepted.
    await this.sql`
      UPDATE clients SET terms_accepted_at = now(), terms_version = (SELECT id FROM site_terms ORDER BY created_at DESC LIMIT 1) WHERE id = ${result.id}
    `;
    if (input.batch) {
      await this.sql`
        INSERT INTO client_batches (client_id, course, label) VALUES (${result.id}, ${input.course}, ${input.batch})
        ON CONFLICT (client_id, course) DO UPDATE SET label = EXCLUDED.label WHERE client_batches.label = ${Batches.NOT_SURE}
      `;
    }
    // The package they picked becomes their agreement (accepted with the terms above). Only their first:
    // registering for another course later keeps it, and changing it is a request in the portal.
    const today = new ZonedCalendar(InvoiceContract.DEFAULT_TIME_ZONE).today();
    const chosen = input.packageId ? await new PackageRepository(this.sql).assign(result.id, input.packageId, today, { firstOnly: true }) : null;
    return { ...result, package: chosen };
  }

  private async enrol(input: RegistrationInput): Promise<{ id: string; added: boolean }> {
    const email = input.email.toLowerCase();
    const [existing] = (await this.sql`
      SELECT id, ${input.course} = ANY(courses) AS has FROM clients WHERE lower(email) = ${email} ORDER BY created_at LIMIT 1
    `) as { id: string; has: boolean }[];
    if (existing) {
      await this.sql`
        UPDATE clients SET
          courses = CASE WHEN ${input.course} = ANY(courses) THEN courses ELSE array_append(courses, ${input.course}) END,
          phone = CASE WHEN phone = '' THEN ${input.phone} ELSE phone END,
          seen_at = CASE WHEN ${input.course} = ANY(courses) THEN seen_at ELSE NULL END,
          updated_at = now()
        WHERE id = ${existing.id}
      `;
      return { id: existing.id, added: !existing.has };
    }
    const [row] = (await this.sql`
      INSERT INTO clients (name, email, phone, address, courses, seen_at)
      VALUES (${input.name}, ${email}, ${input.phone}, '', ARRAY[${input.course}]::text[], NULL)
      RETURNING id
    `) as { id: string }[];
    return { id: row.id, added: true };
  }

  /** Email registration, before the address is proven: parked in 037 until the emailed link is opened. Prunes day-old rows. */
  async park(input: RegistrationInput): Promise<string> {
    const [, [row]] = (await this.sql.transaction([
      this.sql`DELETE FROM student_registrations WHERE created_at < now() - interval '1 day'`,
      this.sql`
        INSERT INTO student_registrations (name, email, phone, course, batch, package_id)
        VALUES (${input.name}, ${input.email.toLowerCase()}, ${input.phone}, ${input.course}, ${input.batch}, ${input.packageId})
        RETURNING id
      `,
    ])) as [unknown, { id: string }[]];
    return row.id;
  }

  /** A parked registration, while its link can still be valid. */
  async parked(id: string): Promise<RegistrationInput | null> {
    if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
    const [row] = (await this.sql`
      SELECT name, email, phone, course, batch, package_id AS "packageId" FROM student_registrations
      WHERE id = ${id} AND created_at > now() - interval '1 day'
    `) as RegistrationInput[];
    return row ?? null;
  }

  /** The enrolled student with this client id (email sign-in links carry the id, not the address). */
  async enrolledById(id: string): Promise<Student | null> {
    if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
    const [row] = (await this.sql`
      SELECT id, name, email,
        client_live_courses(id) AS courses,
        client_ended_batches(clients.id) AS ended
      FROM clients WHERE id = ${id} AND cardinality(courses) > 0
    `) as StudentRow[];
    return row ?? null;
  }

  /** Whether the client has signed in since this moment: an email link issued before then has been used. */
  async signedInSince(clientId: string, since: Date): Promise<boolean> {
    const rows = (await this.sql`SELECT 1 FROM student_sessions WHERE client_id = ${clientId} AND created_at > ${since} LIMIT 1`) as unknown[];
    return rows.length > 0;
  }

  async createSession(clientId: string, tokenHash: string, expiresAt: Date): Promise<void> {
    await this.sql.transaction([
      this.sql`DELETE FROM student_sessions WHERE expires_at < now()`,
      this.sql`INSERT INTO student_sessions (token_hash, client_id, expires_at) VALUES (${tokenHash}, ${clientId}, ${expiresAt})`,
    ]);
  }

  /** The student owning an unexpired session, while they still have a course. */
  async studentBySession(tokenHash: string): Promise<Student | null> {
    const [row] = (await this.sql`
      SELECT clients.id, clients.name, clients.email,
        client_live_courses(clients.id) AS courses,
        client_ended_batches(clients.id) AS ended
      FROM student_sessions s JOIN clients ON clients.id = s.client_id
      WHERE s.token_hash = ${tokenHash} AND s.expires_at > now() AND cardinality(clients.courses) > 0
    `) as StudentRow[];
    return row ?? null;
  }

  async deleteSession(tokenHash: string): Promise<void> {
    await this.sql`DELETE FROM student_sessions WHERE token_hash = ${tokenHash}`;
  }
}
