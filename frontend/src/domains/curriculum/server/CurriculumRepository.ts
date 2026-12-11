import "server-only";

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

  /** "L2.2027" → that syllabus, or null until it's uploaded. */
  async load(id: string): Promise<Curriculum | null> {
    const [row] = (await this
      .sql`SELECT data FROM curricula WHERE id = ${id}`) as {
      data: CurriculumData;
    }[];
    return row ? new Curriculum(row.data) : null;
  }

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

  /** Saves a reading's notes; null removes them. The caller checks the owner and the text (LosProgressContract.readingNote). */
  async saveNote(readingId: string, body: string | null): Promise<void> {
    if (body === null)
      await this.sql`DELETE FROM reading_notes WHERE reading_id = ${readingId}`;
    else
      await this.sql`
        INSERT INTO reading_notes (reading_id, body) VALUES (${readingId}, ${body})
        ON CONFLICT (reading_id) DO UPDATE SET body = EXCLUDED.body, updated_at = now()
      `;
  }
}
