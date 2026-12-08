import { describe, expect, it } from "vitest";

import type { LogEntry } from "../types";
import { TopicAccuracy } from "./TopicAccuracy";

const entry = (over: Partial<LogEntry>): LogEntry => ({
  id: "x",
  date: "2026-12-01",
  minutes: 60,
  kind: "questions",
  topic: null,
  readingId: null,
  attempted: null,
  correct: null,
  confidence: null,
  errorNote: null,
  finishedAt: null,
  mockScores: null,
  ...over,
});

describe("TopicAccuracy", () => {
  it("is weak under 70% or at confidence 1–2, strong at 80%+ with confidence 4–5", () => {
    expect([
      TopicAccuracy.status(0.69, 5),
      TopicAccuracy.status(0.95, 2),
      TopicAccuracy.status(0.75, 3),
      TopicAccuracy.status(0.85, 4),
      TopicAccuracy.status(null, null),
    ]).toEqual(["weak", "weak", "middling", "strong", "middling"]);
  });

  it("weights accuracy by questions, adds mock scores, takes the latest confidence and keeps the errors", () => {
    const rows = TopicAccuracy.rows(
      [
        entry({
          date: "2026-12-02",
          topic: "B",
          attempted: 10,
          correct: 9,
          confidence: 4,
          errorNote: "sign on the swap leg",
        }),
        entry({ topic: "B", attempted: 90, correct: 54, confidence: 2 }),
        entry({
          kind: "mock",
          mockScores: [
            { topic: "A", correct: 8, attempted: 10 },
            { topic: "B", correct: 0, attempted: 0 },
          ],
          errorNote: "ran out of time",
        }),
      ],
      ["A", "B"],
    );
    expect(rows.map((r) => [r.topic, r.correct, r.attempted, r.confidence, r.status])).toEqual([
      ["A", 8, 10, null, "strong"],
      ["B", 63, 100, 4, "weak"],
    ]);
    expect(rows[1].errors).toEqual([{ date: "2026-12-02", note: "sign on the swap leg" }]);
  });

  it("starts the week on Monday", () => {
    expect([TopicAccuracy.weekStart("2026-12-02"), TopicAccuracy.weekStart("2026-12-06"), TopicAccuracy.weekStart("2026-11-30")]).toEqual([
      "2026-11-30",
      "2026-11-30",
      "2026-11-30",
    ]);
  });
});
