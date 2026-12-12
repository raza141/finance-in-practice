import "server-only";

import { PortalCache } from "@/core/cache/PortalCache";
import { Database, type Sql } from "@/core/db/Database";

import { StudyGoalContract } from "@/domains/accountability/services/StudyGoalContract";

import type { MarkInput } from "../services/LosProgressContract";
import type { AskItem, LosMark } from "../types";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** The self-study course names (StudyGoalContract.SELF_STUDY): always open to their student. */
const SELF_STUDY: string[] = Object.values(StudyGoalContract.SELF_STUDY);

/** Students' marks on syllabus LOS (student_los_progress, 081). Every student write is scoped to the session's client id. */
export class LosProgressRepository {
  constructor(private readonly sql: Sql) {}

  static fromEnv(): LosProgressRepository | null {
    const sql = Database.sql();
    return sql ? new LosProgressRepository(sql) : null;
  }

  async marks(clientId: string): Promise<LosMark[]> {
    if (!UUID.test(clientId)) return [];
    return (await this.sql`
      SELECT los_id AS "losId", confidence, ask, note, updated_at AS "updatedAt"
      FROM student_los_progress WHERE client_id = ${clientId}::uuid
    `) as LosMark[];
  }

  /**
   * Saves the mark; one with no confidence and no ask is removed, so "no row" stays "not started". Only with a live
   * goal at the LOS's level ("L3.…" → 3; the course still open, as the study log requires): once access ends, the
   * history is read-only.
   */
  /** Whether save() would take a mark at this level: the same live-goal rule, so the page hides buttons that would fail. */
  async canMark(clientId: string, level: number): Promise<boolean> {
    if (!UUID.test(clientId)) return false;
    const rows = (await this.sql`
      SELECT 1 FROM study_goals g
      WHERE g.client_id = ${clientId}::uuid AND g.level = ${level}
        AND (g.course = ANY(client_live_courses(g.client_id)) OR g.course = ANY(${SELF_STUDY}))
      LIMIT 1
    `) as unknown[];
    return rows.length > 0;
  }

  async save(clientId: string, mark: MarkInput): Promise<boolean> {
    if (!UUID.test(clientId)) return false;
    PortalCache.forgetStudent(clientId);
    if (mark.confidence === null && !mark.ask) {
      await this
        .sql`DELETE FROM student_los_progress WHERE client_id = ${clientId}::uuid AND los_id = ${mark.losId}`;
      return true;
    }
    const rows = await this.sql`
      INSERT INTO student_los_progress (client_id, los_id, confidence, ask, note)
      SELECT ${clientId}::uuid, ${mark.losId}, ${mark.confidence}, ${mark.ask}, ${mark.note}
      WHERE EXISTS (
        SELECT 1 FROM study_goals g
        WHERE g.client_id = ${clientId}::uuid AND g.level = substr(${mark.losId}, 2, 1)::int
          AND (g.course = ANY(client_live_courses(g.client_id)) OR g.course = ANY(${SELF_STUDY}))
      )
      ON CONFLICT (client_id, los_id) DO UPDATE
        SET confidence = EXCLUDED.confidence, ask = EXCLUDED.ask, note = EXCLUDED.note, updated_at = now()
      RETURNING 1
    `;
    return rows.length > 0;
  }

  /** The student's EOC question count per reading id (student_reading_progress, 082). */
  async eocTotals(clientId: string): Promise<Record<string, number>> {
    if (!UUID.test(clientId)) return {};
    const rows = (await this.sql`
      SELECT reading_id AS "readingId", eoc_total AS total FROM student_reading_progress WHERE client_id = ${clientId}::uuid
    `) as { readingId: string; total: number }[];
    return Object.fromEntries(rows.map((r) => [r.readingId, r.total]));
  }

  /** Saves or clears a reading's EOC count, under the same live-goal rule as marks. */
  async saveEocTotal(
    clientId: string,
    readingId: string,
    total: number | null,
  ): Promise<boolean> {
    if (!UUID.test(clientId)) return false;
    if (total === null) {
      await this
        .sql`DELETE FROM student_reading_progress WHERE client_id = ${clientId}::uuid AND reading_id = ${readingId}`;
      return true;
    }
    const rows = await this.sql`
      INSERT INTO student_reading_progress (client_id, reading_id, eoc_total)
      SELECT ${clientId}::uuid, ${readingId}, ${total}
      WHERE EXISTS (
        SELECT 1 FROM study_goals g
        WHERE g.client_id = ${clientId}::uuid AND g.level = substr(${readingId}, 2, 1)::int
          AND (g.course = ANY(client_live_courses(g.client_id)) OR g.course = ANY(${SELF_STUDY}))
      )
      ON CONFLICT (client_id, reading_id) DO UPDATE SET eoc_total = EXCLUDED.eoc_total, updated_at = now()
      RETURNING 1
    `;
    return rows.length > 0;
  }

  /** Every "Ask in session" LOS of students still studying that LOS's level, for the Tutor Board (owner only): by student, oldest first. */
  async askQueue(): Promise<AskItem[]> {
    return (await this.sql`
      SELECT p.client_id AS "clientId", c.name, p.los_id AS "losId", p.note, p.updated_at AS "updatedAt"
      FROM student_los_progress p JOIN clients c ON c.id = p.client_id
      WHERE p.ask AND EXISTS (
        SELECT 1 FROM study_goals g
        WHERE g.client_id = p.client_id AND g.level = substr(p.los_id, 2, 1)::int
          AND (g.course = ANY(client_live_courses(g.client_id)) OR g.course = ANY(${SELF_STUDY}))
      )
      ORDER BY c.name, p.updated_at
    `) as AskItem[];
  }

  /** The tutor covered it: the ask and its note go; the student's confidence stays (or the row goes if there's none). */
  async clearAsk(clientId: string, losId: string): Promise<boolean> {
    if (!UUID.test(clientId)) return false;
    const [updated, deleted] = await this.sql.transaction([
      this.sql`
        UPDATE student_los_progress SET ask = false, note = NULL, updated_at = now()
        WHERE client_id = ${clientId}::uuid AND los_id = ${losId} AND ask AND confidence IS NOT NULL
        RETURNING 1
      `,
      this.sql`
        DELETE FROM student_los_progress
        WHERE client_id = ${clientId}::uuid AND los_id = ${losId} AND ask AND confidence IS NULL
        RETURNING 1
      `,
    ]);
    return (updated as unknown[]).length + (deleted as unknown[]).length > 0;
  }
}
