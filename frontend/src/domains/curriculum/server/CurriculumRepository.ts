import "server-only";

import { PortalCache } from "@/core/cache/PortalCache";
import { Database, type Sql } from "@/core/db/Database";

import { Curriculum } from "../services/Curriculum";
import type { CurriculumData } from "../types";

/** The syllabus data (curricula, 081). Uploaded from the owner's machine, never committed: it's CFA Institute's text. */
export class CurriculumRepository {
  constructor(private readonly sql: Sql) {}

  static fromEnv(): CurriculumRepository | null {
    const sql = Database.sql();
    return sql ? new CurriculumRepository(sql) : null;
  }

  /**
   * "L2.2027" → that syllabus, or null until it's uploaded. Kept in memory for an hour: it's ~70 KB, read on every reading
   * page, and changes only when the upload script runs.
   * ponytail: per server instance, so a fresh upload shows within the hour; key on updated_at if that ever matters.
   */
  async load(id: string): Promise<Curriculum | null> {
    const kept = CurriculumRepository.kept.get(id);
    if (kept && kept.until > Date.now()) return kept.curriculum;
    const [row] = (await this
      .sql`SELECT data FROM curricula WHERE id = ${id}`) as {
      data: CurriculumData;
    }[];
    if (!row) return null;
    const curriculum = new Curriculum(row.data);
    CurriculumRepository.kept.set(id, { curriculum, until: Date.now() + 60 * 60 * 1000 });
    return curriculum;
  }

  private static readonly kept = new Map<string, { curriculum: Curriculum; until: number }>();

  /** "L2.2027" → the reading ids that have the tutor's notes (reading_notes, 098), without the bodies. */
  async notedReadings(id: string): Promise<string[]> {
    const rows = (await this
      .sql`SELECT reading_id FROM reading_notes WHERE starts_with(reading_id, ${`${id}.`})`) as {
      reading_id: string;
    }[];
    return rows.map((r) => r.reading_id);
  }

  /** One reading's notes, or null. */
  async note(
    readingId: string,
  ): Promise<{ body: string; updatedAt: string } | null> {
    const [row] = (await this
      .sql`SELECT body, updated_at::text AS "updatedAt" FROM reading_notes WHERE reading_id = ${readingId}`) as {
      body: string;
      updatedAt: string;
    }[];
    return row ?? null;
  }

  /** The books ("EQ") of a syllabus that have a formula sheet. */
  async formulaSubjects(syllabusId: string): Promise<string[]> {
    const rows = (await this.sql`SELECT subject FROM formula_sheets WHERE syllabus_id = ${syllabusId}`) as { subject: string }[];
    return rows.map((r) => r.subject);
  }

  async formulaSheet(syllabusId: string, subject: string): Promise<string | null> {
    const [row] = (await this.sql`SELECT body FROM formula_sheets WHERE syllabus_id = ${syllabusId} AND subject = ${subject}`) as { body: string }[];
    return row?.body ?? null;
  }

  /** Saves a reading's notes; null removes them. The caller checks the owner and the text (LosProgressContract.readingNote). */
  async saveNote(readingId: string, body: string | null): Promise<void> {
    PortalCache.forgetContent();
    if (body === null)
      await this.sql`DELETE FROM reading_notes WHERE reading_id = ${readingId}`;
    else
      await this.sql`
        INSERT INTO reading_notes (reading_id, body) VALUES (${readingId}, ${body})
        ON CONFLICT (reading_id) DO UPDATE SET body = EXCLUDED.body, updated_at = now()
      `;
  }
}
