import type { LogEntry } from "../types";

export type TopicStatus = "weak" | "middling" | "strong";

export interface TopicRow {
  topic: string;
  correct: number;
  attempted: number;
  /** correct ÷ attempted over every entry and mock on the module; null before any questions. */
  accuracy: number | null;
  /** The latest confidence given for the module. */
  confidence: number | null;
  status: TopicStatus;
  /** Biggest errors, newest first: the error log for the final review. */
  errors: { date: string; note: string }[];
}

/** Accuracy by module from the study log, for the red/gold/emerald list. Pure. */
export class TopicAccuracy {
  /** Weak: under 70% or confidence 1–2. Strong: 80% or more and confidence 4–5. Anything else is middling. */
  static readonly TARGET = 0.7;
  static readonly STRONG = 0.8;

  static status(accuracy: number | null, confidence: number | null): TopicStatus {
    if ((accuracy !== null && accuracy < TopicAccuracy.TARGET) || (confidence !== null && confidence <= 2)) return "weak";
    if (accuracy !== null && accuracy >= TopicAccuracy.STRONG && (confidence === null || confidence >= 4)) return "strong";
    return "middling";
  }

  /** `entries` newest first. Modules in `order`, then any others (an old module name), skipping modules never logged. */
  static rows(entries: readonly LogEntry[], order: readonly string[]): TopicRow[] {
    const by = new Map<string, Omit<TopicRow, "accuracy" | "status">>();
    const row = (topic: string) =>
      by.get(topic) ??
      by
        .set(topic, {
          topic,
          correct: 0,
          attempted: 0,
          confidence: null,
          errors: [],
        })
        .get(topic)!;
    for (const e of entries) {
      for (const s of e.mockScores ?? []) {
        const r = row(s.topic);
        r.correct += s.correct;
        r.attempted += s.attempted;
      }
      if (!e.topic) continue;
      const r = row(e.topic);
      if (e.attempted !== null && e.correct !== null) {
        r.correct += e.correct;
        r.attempted += e.attempted;
      }
      r.confidence ??= e.confidence;
      if (e.errorNote) r.errors.push({ date: e.date, note: e.errorNote });
    }
    const rank = (t: string) => (order.includes(t) ? order.indexOf(t) : order.length);
    return [...by.values()]
      .sort((a, b) => rank(a.topic) - rank(b.topic))
      .map((r) => {
        const accuracy = r.attempted > 0 ? r.correct / r.attempted : null;
        return {
          ...r,
          accuracy,
          status: TopicAccuracy.status(accuracy, r.confidence),
        };
      });
  }

  /** The weak modules, worst first: lowest accuracy, then (weak on confidence alone) lowest confidence. */
  static weak(rows: readonly TopicRow[]): TopicRow[] {
    return rows.filter((r) => r.status === "weak").toSorted((a, b) => (a.accuracy ?? 1) - (b.accuracy ?? 1) || (a.confidence ?? 5) - (b.confidence ?? 5));
  }

  /** Mock-day errors have no module: kept apart so the review still sees them. */
  static mockErrors(entries: readonly LogEntry[]): { date: string; note: string }[] {
    return entries.filter((e) => e.kind === "mock" && e.errorNote).map((e) => ({ date: e.date, note: e.errorNote! }));
  }

  /** Monday of the week holding `today` (yyyy-mm-dd). */
  static weekStart(today: string): string {
    const back = (new Date(`${today}T00:00:00Z`).getUTCDay() + 6) % 7;
    return new Date(Date.parse(`${today}T00:00:00Z`) - back * 86_400_000).toISOString().slice(0, 10);
  }
}
