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

describe("planned breaks", () => {
  const M = 60_000;
  it("counts the stretch from the start or the last resume, and breaks exactly at its length", () => {
    const s = C.start(0, 120);
    expect(C.untilBreakMs(s, 59 * M, 60)).toBe(M);
    expect(C.untilBreakMs(s, 30 * M, 0)).toBeNull();
    // Noticed late (a sleeping tab): the break still starts at 60 minutes and lasts 15.
    const b = C.takeBreak(s, 60, 15);
    expect(C.onBreak(b)).toBe(true);
    expect(C.elapsedMs(b, 70 * M)).toBe(60 * M);
    expect(C.breakLeftMs(b, 70 * M)).toBe(5 * M);
    expect(C.untilBreakMs(b, 70 * M, 60)).toBeNull();
    const back = C.resume(b, 80 * M);
    expect(C.onBreak(back)).toBe(false);
    expect(C.elapsedMs(back, 90 * M)).toBe(70 * M);
    expect(C.untilBreakMs(back, 90 * M, 60)).toBe(50 * M);
  });
  it("an ordinary pause is not a break", () => {
    expect(C.onBreak(C.pause(C.start(0, 60), M))).toBe(false);
  });
  it("steps break settings within range, every down to off and back", () => {
    expect(C.stepBreak(30, -15, C.BREAK_EVERY, true)).toBe(0);
    expect(C.stepBreak(0, 15, C.BREAK_EVERY, true)).toBe(30);
    expect(C.stepBreak(0, -15, C.BREAK_EVERY, true)).toBe(0);
    expect(C.stepBreak(180, 15, C.BREAK_EVERY, true)).toBe(180);
    expect(C.stepBreak(5, -5, C.BREAK_LEN, false)).toBe(5);
  });
});
