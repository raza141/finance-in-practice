import { describe, expect, it } from "vitest";

import type { LogEntry } from "../types";
import { StudySchedule } from "./StudySchedule";
import { StudyStatus } from "./StudyStatus";
import { TopicAccuracy } from "./TopicAccuracy";

const every = new StudySchedule([{ from: "2026-11-01", timeZone: "Asia/Dubai", days: [1, 2, 3, 4, 5, 6, 7] }]);
const entry = (over: Partial<LogEntry>): LogEntry => ({
  id: "x",
  date: "2026-12-02",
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

describe("StudyStatus", () => {
  it("rates pace at 95% and 80% of planned, and judges nothing when nothing is planned yet", () => {
    expect(
      [
        [95, 100],
        [94, 100],
        [80, 100],
        [79, 100],
        [5, 0],
      ].map(([d, p]) => StudyStatus.paceSignal(d, p)),
    ).toEqual(["on_track", "slipping", "slipping", "at_risk", null]);
  });

  it("plans hours at target ÷ study days, counting the days before today for the total and the week", () => {
    // 350 h over 70 study days = 5 h a day; Wednesday 2 Dec: Mon and Tue have passed this week, 10 days in total.
    const pace = StudyStatus.pace({
      goal: { targetHours: 350 } as never,
      plan: { total: 70, elapsed: 10, hoursDone: 45, restDay: false } as never,
      schedule: every,
      today: "2026-12-02",
      week: { hours: 9, today: 2, target: 35 },
    });
    expect(pace.total).toEqual({ done: 45, planned: 50, signal: "slipping" });
    expect(pace.week).toEqual({ done: 9, planned: 10, signal: "slipping" });
    expect(pace.today).toEqual({ done: 2, planned: 5, signal: "at_risk" });
  });

  it("places the plan: behind by the oldest undone day, ahead by the furthest done day, skipped ignored", () => {
    const today = "2026-12-10";
    expect(
      StudyStatus.position(
        [
          { dueOn: "2026-12-07", status: "planned" },
          { dueOn: "2026-12-09", status: "planned" },
        ],
        today,
      ),
    ).toEqual({ kind: "behind", days: 3 });
    expect(
      StudyStatus.position(
        [
          { dueOn: "2026-12-07", status: "skipped" },
          { dueOn: "2026-12-12", status: "done" },
        ],
        today,
      ),
    ).toEqual({ kind: "ahead", days: 2 });
    expect(
      StudyStatus.position(
        [
          { dueOn: "2026-12-10", status: "planned" },
          { dueOn: null, status: "planned" },
        ],
        today,
      ),
    ).toEqual({ kind: "on" });
    expect([StudyStatus.positionSignal({ kind: "behind", days: 2 }), StudyStatus.positionSignal({ kind: "behind", days: 3 })]).toEqual(["slipping", "at_risk"]);
  });

  it("takes accuracy over the last 7 days at 70% and 60%", () => {
    const entries = [
      entry({ date: "2026-12-02", attempted: 10, correct: 7 }),
      entry({ date: "2026-11-26", attempted: 10, correct: 5 }),
      entry({ date: "2026-11-25", attempted: 50, correct: 0 }),
    ];
    expect(StudyStatus.accuracy(entries, "2026-12-02")).toMatchObject({ correct: 12, attempted: 20, signal: "slipping" });
    expect(StudyStatus.accuracy([], "2026-12-02").signal).toBeNull();
  });

  it("lists weak modules worst first", () => {
    const rows = TopicAccuracy.rows(
      [
        entry({ topic: "A", attempted: 10, correct: 6, confidence: 3 }),
        entry({ topic: "B", attempted: 10, correct: 9, confidence: 1 }),
        entry({ topic: "C", attempted: 10, correct: 4, confidence: 4 }),
      ],
      ["A", "B", "C"],
    );
    expect(TopicAccuracy.weak(rows).map((r) => r.topic)).toEqual(["C", "A", "B"]);
  });
});
