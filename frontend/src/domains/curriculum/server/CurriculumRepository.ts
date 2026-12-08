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
    const [row] = (await this.sql`SELECT data FROM curricula WHERE id = ${id}`) as { data: CurriculumData }[];
    return row ? new Curriculum(row.data) : null;
  }
}
