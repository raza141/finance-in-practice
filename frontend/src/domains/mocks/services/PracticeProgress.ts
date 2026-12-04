import type { ChapterMark } from "../types";
import { MockGrader } from "./MockGrader";

export interface ChapterLine {
  name: string;
  pct: number;
  questions: number;
  sets: number;
  /** The newest set that had this chapter, to review it. */
  last: { pct: number; at: string; link: string };
}

export interface BookLine {
  name: string;
  pct: number;
  questions: number;
  /** Weakest first. */
  chapters: ChapterLine[];
}

export interface PracticeSummary {
  sets: number;
  questions: number;
  /** Right answers over every end-of-chapter question answered. */
  pct: number;
  /** Newest set minus the first, in percentage points; null with one set. */
  change: number | null;
  /** Weakest first: where a review helps most. */
  books: BookLine[];
}

/**
 * Practice sets (end of chapter and topic) for the Progress tab, by book then chapter (Kaplan's question bank view, without the boxes).
 * Books and chapters match ignoring case and spaces at the ends, as in MockProgress. Pure.
 */
export class PracticeProgress {
  static build(rows: readonly ChapterMark[]): PracticeSummary | null {
    if (rows.length === 0) return null;
    const sets = new Map<string, { correct: number; total: number }>();
    const books = new Map<
      string,
      { name: string; chapters: Map<string, { name: string; correct: number; total: number; sets: Set<string>; last: ChapterLine["last"] }> }
    >();
    for (const r of rows) {
      const set = sets.get(r.attemptId) ?? { correct: 0, total: 0 };
      set.correct += r.correct;
      set.total += r.total;
      sets.set(r.attemptId, set);
      const bookKey = r.topic.trim().toLowerCase();
      const book = books.get(bookKey) ?? { name: r.topic.trim(), chapters: new Map() };
      const chapterName = r.chapter.trim() || "Other";
      const ch = book.chapters.get(chapterName.toLowerCase()) ?? {
        name: chapterName,
        correct: 0,
        total: 0,
        sets: new Set<string>(),
        last: { pct: 0, at: r.at, link: "" },
      };
      ch.correct += r.correct;
      ch.total += r.total;
      ch.sets.add(r.attemptId);
      // Rows come oldest first, so the last one seen is the newest set.
      ch.last = { pct: MockGrader.percent(r.correct, r.total), at: r.at, link: `/student/mocks/${r.attemptId}` };
      book.chapters.set(chapterName.toLowerCase(), ch);
      books.set(bookKey, book);
    }
    const setPcts = [...sets.values()].map((s) => MockGrader.percent(s.correct, s.total));
    const correct = rows.reduce((n, r) => n + r.correct, 0);
    const total = rows.reduce((n, r) => n + r.total, 0);
    const byPct = <T extends { pct: number; name: string }>(a: T, b: T) => a.pct - b.pct || a.name.localeCompare(b.name);
    return {
      sets: sets.size,
      questions: total,
      pct: MockGrader.percent(correct, total),
      change: setPcts.length >= 2 ? setPcts.at(-1)! - setPcts[0] : null,
      books: [...books.values()]
        .map((b) => {
          const chapters = [...b.chapters.values()]
            .map((c) => ({ name: c.name, pct: MockGrader.percent(c.correct, c.total), questions: c.total, sets: c.sets.size, last: c.last }))
            .sort(byPct);
          const bc = [...b.chapters.values()].reduce((n, c) => n + c.correct, 0);
          const bt = chapters.reduce((n, c) => n + c.questions, 0);
          return { name: b.name, pct: MockGrader.percent(bc, bt), questions: bt, chapters };
        })
        .sort(byPct),
    };
  }
}
