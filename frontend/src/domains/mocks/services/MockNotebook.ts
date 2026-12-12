import type { CfaLevel, NotebookEntry, OptionLetter } from "../types";

/** One answer the student gave, in a closed attempt. `key` is the bank question however many copies it has. */
export interface NotebookRow extends Omit<NotebookEntry, "lastWrong" | "timesWrong" | "timesFlagged" | "streak" | "at"> {
  key: string;
  level: CfaLevel;
  selected: OptionLetter | null;
  /** Flagged in that attempt: right but unsure counts as a miss. */
  flagged: boolean;
  at: Date;
}

/** The mistakes notebook: every question a student has got wrong, left blank or flagged, until they get it right (unflagged) twice in a row. */
export class MockNotebook {
  static readonly RIGHT_TO_CLEAR = 2;

  /** `rows` oldest first. Newest-met first, so what they just missed is at the top. */
  static build(rows: readonly NotebookRow[]): NotebookEntry[] {
    const seen = new Map<string, NotebookEntry>();
    for (const { key, selected, flagged, at, ...q } of rows) {
      const before = seen.get(key);
      const right = selected === q.correct;
      const sure = right && !flagged;
      seen.set(key, {
        ...q,
        timesWrong: (before?.timesWrong ?? 0) + (right ? 0 : 1),
        timesFlagged: (before?.timesFlagged ?? 0) + (right && flagged ? 1 : 0),
        streak: sure ? (before?.streak ?? 0) + 1 : 0,
        lastWrong: right ? (before?.lastWrong ?? null) : selected,
        at: at.toISOString(),
      });
    }
    return [...seen.values()].filter((e) => e.timesWrong + e.timesFlagged > 0 && e.streak < MockNotebook.RIGHT_TO_CLEAR).sort((a, b) => b.at.localeCompare(a.at));
  }

  /** Days until a question comes back, by how many times in a row it has been right and sure since the last miss. */
  static readonly INTERVALS = [1, 3, 7, 21];

  /** When the question is due again: the last time it was met plus the interval its streak has reached. */
  static dueAt(e: Pick<NotebookEntry, "at" | "streak">): Date {
    const days = MockNotebook.INTERVALS[Math.min(e.streak, MockNotebook.INTERVALS.length - 1)];
    return new Date(Date.parse(e.at) + days * 86_400_000);
  }

  /** Due once its due day (in Dubai) is today or past: a question due at 18:00 today is due this morning. */
  static isDue(e: Pick<NotebookEntry, "at" | "streak">, now: Date): boolean {
    return MockNotebook.DUBAI_DAY.format(MockNotebook.dueAt(e)) <= MockNotebook.DUBAI_DAY.format(now);
  }

  /** "2026-12-13": sorts as text. */
  private static readonly DUBAI_DAY = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dubai", year: "numeric", month: "2-digit", day: "2-digit" });

  /**
   * A notebook practice run: the questions due again first (longest overdue first), then the newest, up to `max`; then
   * grouped by topic and case so an item set's questions sit together.
   */
  static practice(book: readonly NotebookEntry[], max = MockNotebook.PRACTICE_MAX, now = new Date()): NotebookEntry[] {
    const due = book.filter((e) => MockNotebook.isDue(e, now)).sort((a, b) => MockNotebook.dueAt(a).getTime() - MockNotebook.dueAt(b).getTime());
    const rest = book.filter((e) => !MockNotebook.isDue(e, now));
    return [...due, ...rest].slice(0, max).sort((a, b) => a.topic.localeCompare(b.topic) || a.vignette.localeCompare(b.vignette));
  }

  static readonly PRACTICE_MAX = 30;

  static dueCount(book: readonly Pick<NotebookEntry, "at" | "streak">[], now = new Date()): number {
    return book.filter((e) => MockNotebook.isDue(e, now)).length;
  }
}
