import type { MockQuestion } from "@/domains/mocks/types";

/** One case of a reading's end-of-chapter practice: the vignette's questions, named after the analyst it opens with. */
export type EocSet = { name: string; questions: MockQuestion[] };

/**
 * A reading's end-of-chapter practice: the bank's practice cases whose chapter is the reading's title, grouped by vignette.
 * A finished set is saved as a private "chapter" attempt titled `EOC · Reading 19 · Leila Saadeh`, so its score finds its
 * case again by name, whatever order the bank returns. Pure.
 */
export class EocSets {
  static readonly SOURCE = "End of chapter";

  /** "Leila Saadeh, CFA, is preparing…" → "Leila Saadeh". */
  static caseName(vignette: string): string {
    const head = vignette
      .trim()
      .split(/[,.\n]/)[0]
      .trim();
    return head.length <= 40 ? head : `${head.slice(0, 39).trimEnd()}…`;
  }

  /** Questions in bank order → cases in order of their first question; within a case, bank order. */
  static group(questions: readonly MockQuestion[]): EocSet[] {
    const sets = new Map<string, EocSet>();
    for (const q of questions) {
      const set = sets.get(q.vignette) ?? {
        name: EocSets.caseName(q.vignette),
        questions: [],
      };
      set.questions.push(q);
      sets.set(q.vignette, set);
    }
    return [...sets.values()];
  }

  static title(readingN: number, name: string): string {
    return `EOC · Reading ${readingN} · ${name}`;
  }

  /** The reading's Practice list: where a case's player and results lead back to. */
  static practiceHref(readingId: string): string {
    return `/student/study/${readingId}?part=practice`;
  }

  /** "EOC · Reading 19 · Leila Saadeh" → 19, or null for any other title. */
  static readingN(title: string): number | null {
    const m = /^EOC · Reading (\d+) · /.exec(title);
    return m ? Number(m[1]) : null;
  }

  /** The case name of a saved attempt's title for this reading, or null. */
  static nameOf(title: string, readingN: number): string | null {
    const prefix = `EOC · Reading ${readingN} · `;
    return title.startsWith(prefix) ? title.slice(prefix.length) : null;
  }
}
