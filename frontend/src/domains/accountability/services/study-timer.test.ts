import { describe, expect, it } from "vitest";

import { StudyTimerClock as C } from "./StudyTimerClock";

const MIN = 60_000;

describe("StudyTimerClock", () => {
  it("counts running time only, across a pause", () => {
    let s = C.start(0, 60);
    s = C.pause(s, 20 * MIN);
    expect(C.elapsedMs(s, 50 * MIN)).toBe(20 * MIN);
    s = C.resume(s, 50 * MIN);
    expect(C.minutes(s, 65 * MIN)).toBe(35);
  });

  it("stops at the log's 8-hour cap and asks after 3 hours running", () => {
    const s = C.start(0, 60);
    expect(C.needsCheckIn(s, 179 * MIN)).toBe(false);
    expect(C.needsCheckIn(s, 180 * MIN)).toBe(true);
    expect(C.minutes(s, 600 * MIN)).toBe(480);
    expect(C.capped(s, 480 * MIN)).toBe(true);
    expect(C.needsCheckIn(C.pause(s, 10 * MIN), 400 * MIN)).toBe(false);
  });

  it("defaults the goal to what's left today, else a day's hours, in quarter hours", () => {
    expect(C.defaultTarget(1.4, 3)).toBe(90);
    expect(C.defaultTarget(0, 2.5)).toBe(150);
    expect(C.defaultTarget(0.05, 3)).toBe(15);
    expect(C.defaultTarget(0, 12)).toBe(480);
  });

  it("keeps what was picked at the start, for the log form", () => {
    expect(C.start(0, 60, { kind: "questions", topic: "Fixed Income" })).toMatchObject({ kind: "questions", topic: "Fixed Income" });
    expect(C.start(0, 60)).toMatchObject({ kind: null, topic: null, readingId: null });
    expect(C.start(0, 60, { topic: "Fixed Income", readingId: "L2.2027.23" })).toMatchObject({ topic: "Fixed Income", readingId: "L2.2027.23" });
  });

  it("formats", () => {
    expect(C.clock(65 * 60_000 + 9_000)).toBe("1:05:09");
    expect(C.clock(309_000)).toBe("5:09");
    expect(C.span(150)).toBe("2 h 30 min");
    expect(C.span(45)).toBe("45 min");
  });
});

describe("break due", () => {
  it("after 50 minutes running since the start or the last resume, never while paused", () => {
    const t0 = 1_000_000;
    const s = C.start(t0, 60);
    expect(C.breakDue(s, t0 + 49 * 60_000)).toBe(false);
    expect(C.breakDue(s, t0 + 50 * 60_000)).toBe(true);
    const paused = C.pause(s, t0 + 55 * 60_000);
    expect(C.breakDue(paused, t0 + 60 * 60_000)).toBe(false);
    const resumed = C.resume(paused, t0 + 60 * 60_000);
    expect(C.breakDue(resumed, t0 + 61 * 60_000)).toBe(false);
  });
});
