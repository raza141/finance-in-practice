import { describe, expect, it } from "vitest";

import { WhatsAppSchedule } from "./WhatsAppSchedule";
import { WhatsAppText } from "./WhatsAppText";

const dubai = (time: string, day = "03") => new Date(`2026-12-${day}T${time}:00+04:00`);
const idle = { connected: true, due: null, scanFailed: false, downSince: null, alertMinutes: 30 };
const minutes = (now: Date, state: Partial<typeof idle> | Record<string, unknown> = {}) =>
  Math.round(WhatsAppSchedule.waitSeconds(now, { ...idle, ...state } as Parameters<typeof WhatsAppSchedule.waitSeconds>[1]) / 60);

describe("WhatsAppSchedule", () => {
  it("checks at 09:00 and 20:00 Dubai, and wakes for a queued reminder", () => {
    expect(minutes(dubai("12:00"))).toBe(480); // 20:00
    expect(minutes(dubai("21:00"))).toBe(720); // 09:00 next day
    expect(minutes(dubai("07:10"))).toBe(110); // 09:00
    expect(minutes(dubai("12:00"), { due: dubai("12:40") })).toBe(40);
    expect(minutes(dubai("12:00"), { scanFailed: true })).toBe(30);
  });

  it("never turns into a tight loop", () => {
    expect(WhatsAppSchedule.waitSeconds(dubai("12:00"), { ...idle, due: dubai("11:59") })).toBe(30);
    expect(minutes(dubai("19:59"), { connected: false, due: dubai("19:30", "04") })).toBe(1);
    expect(minutes(dubai("12:00"), { connected: false, downSince: dubai("11:50") })).toBe(20); // the owner's alert
    expect(minutes(dubai("12:40"), { connected: false, downSince: dubai("11:50") })).toBe(440);
  });

  it("closes the day at 20:00 Dubai", () => {
    expect(WhatsAppSchedule.lastClosing(dubai("19:59"))).toEqual(dubai("20:00", "02"));
    expect(WhatsAppSchedule.lastClosing(dubai("20:00"))).toEqual(dubai("20:00"));
    expect(WhatsAppSchedule.lastClosing(dubai("01:00", "04"))).toEqual(dubai("20:00"));
  });

  it("knows the last daily check", () => {
    expect(WhatsAppSchedule.lastCheck(dubai("08:59"))).toEqual(dubai("20:00", "02"));
    expect(WhatsAppSchedule.lastCheck(dubai("09:00"))).toEqual(dubai("09:00"));
    expect(WhatsAppSchedule.lastCheck(dubai("19:59"))).toEqual(dubai("09:00"));
    expect(WhatsAppSchedule.lastCheck(dubai("23:00"))).toEqual(dubai("20:00"));
  });

  it("over many busy months: every reminder seen at a check goes on time, for a few compute hours", () => {
    let seed = 7;
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const start = dubai("09:17", "01").getTime();
    const M = 60_000;
    let worstHours = 0;
    for (let month = 0; month < 40; month++) {
      const bookings = Array.from({ length: 150 }, () => {
        const made = start + random() * 27 * 1440 * M;
        const begins = new Date(made + (random() < 0.5 ? 180 + random() * 120 : 180 + random() * 4140) * M);
        return { made, plan: WhatsAppText.reminders(begins, new Date(made))[0], seenAt: 0, sentAt: 0 };
      });
      let at = start;
      let polls = 0;
      let awake = 0;
      let until = 0;
      while (at < start + 31 * 1440 * M) {
        let due: Date | null = null;
        for (const b of bookings) {
          if (b.sentAt || b.made > at) continue;
          b.seenAt ||= at;
          const due_ = b.plan.notBefore;
          if (due_.getTime() <= at) {
            if (at < b.plan.expiresAt.getTime()) b.sentAt = at;
          } else if (due_.getTime() - at <= WhatsAppSchedule.LOOK_AHEAD_MINUTES * M && (!due || due_ < due)) due = due_;
        }
        awake += Math.max(0, at + (5 * M + 10_000) - Math.max(at, until));
        until = at + 5 * M + 10_000;
        polls++;
        at += WhatsAppSchedule.waitSeconds(new Date(at), { ...idle, due }) * 1000;
      }
      for (const b of bookings) {
        // Seen at a check before its reminder was due: it must go within a minute of it.
        if (b.seenAt && b.seenAt < b.plan.notBefore.getTime()) expect(b.sentAt - b.plan.notBefore.getTime()).toBeLessThan(M);
      }
      expect(polls).toBeLessThan(250);
      worstHours = Math.max(worstHours, (awake / 3_600_000) * 0.25);
    }
    console.info(`idle gateway, worst month: ${worstHours.toFixed(1)} compute hours`);
    expect(worstHours).toBeLessThan(6);
  });
});
