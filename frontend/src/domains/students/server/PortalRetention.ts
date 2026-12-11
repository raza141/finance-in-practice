import "server-only";

import type { Sql } from "@/core/db/Database";

/**
 * The privacy promise: a student's portal records go 24 months after their portal access ends.
 * "Ended" means every batch they were ever in closed (batch_access_ends, 071) over 24 months ago;
 * a student with no batch, or any batch still open, keeps everything. The client row, invoices,
 * sessions, agreements and exam results stay (billing and accounting rules).
 */
export class PortalRetention {
  static readonly MONTHS = 24;

  constructor(private readonly sql: Sql) {}

  /** Idempotent: a second run finds nothing. Attempts go before the student's own mocks (RESTRICT). */
  async run(): Promise<number> {
    const gone = (await this.sql`
      SELECT cb.client_id AS id FROM client_batches cb LEFT JOIN batches b ON b.course = cb.course AND b.label = cb.label
      GROUP BY cb.client_id
      HAVING bool_and(b.id IS NOT NULL AND batch_access_ends(cb, b) < current_date - make_interval(months => ${PortalRetention.MONTHS}))
    `) as { id: string }[];
    if (gone.length === 0) return 0;
    const ids = gone.map((g) => g.id);
    const results = await this.sql.transaction([
      // Not counted: RETURNING nothing.
      this.sql`UPDATE clients SET password_hash = NULL WHERE id = ANY(${ids}::uuid[])`,
      this.sql`DELETE FROM mock_attempts WHERE client_id = ANY(${ids}::uuid[]) RETURNING 1`,
      this.sql`DELETE FROM mock_exams WHERE owner_client = ANY(${ids}::uuid[]) RETURNING 1`,
      this.sql`DELETE FROM study_log WHERE client_id = ANY(${ids}::uuid[]) RETURNING 1`,
      this.sql`DELETE FROM study_goals WHERE client_id = ANY(${ids}::uuid[]) RETURNING 1`,
      this.sql`DELETE FROM study_schedules WHERE client_id = ANY(${ids}::uuid[]) RETURNING 1`,
      this.sql`DELETE FROM study_plan_items WHERE client_id = ANY(${ids}::uuid[]) RETURNING 1`,
      this.sql`DELETE FROM question_asks WHERE client_id = ANY(${ids}::uuid[]) RETURNING 1`,
      this.sql`DELETE FROM student_los_progress WHERE client_id = ANY(${ids}::uuid[]) RETURNING 1`,
    ]);
    return results.reduce((n, rows) => n + (rows as unknown[]).length, 0);
  }
}
