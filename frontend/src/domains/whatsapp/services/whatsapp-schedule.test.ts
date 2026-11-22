import { describe, expect, it } from "vitest";

import { WhatsAppSchedule } from "./WhatsAppSchedule";
import { WhatsAppText } from "./WhatsAppText";

const dubai = (time: string, day = "03") => new Date(`2026-12-${day}T${time}:00+04:00`);
const idle = { connected: true, lastScanAt: null, due: null, scanFailed: false, downSince: null, alertMinutes: 30 };
const minutes = (now: Date, state: Partial<typeof idle> | Record<string, unknown> = {}) =>
  Math.round(WhatsAppSchedule.waitSeconds(now, { ...idle, ...state } as Parameters<typeof WhatsAppSchedule.waitSeconds>[1]) / 60);

describe("WhatsAppSchedule", () => {
  it("wakes at the earliest thing that matters", () => {
    expect(minutes(dubai("12:00"))).toBe(120);
    expect(minutes(dubai("12:00"), { due: dubai("12:40") })).toBe(40);
    expect(minutes(dubai("19:15"))).toBe(45); // closing
    expect(minutes(dubai("07:10"))).toBe(50); // quiet hours end
    expect(minutes(dubai("12:04"), { lastScanAt: dubai("12:00") })).toBe(116); // a follow-up poll
    expect(minutes(dubai("12:00"), { scanFailed: true })).toBe(30);
  });

  it("never turns into a tight loop", () => {
    expect(WhatsAppSchedule.waitSeconds(dubai("12:00"), { ...idle, due: dubai("11:59") })).toBe(30);
    expect(minutes(dubai("12:00"), { lastScanAt: dubai("08:00") })).toBe(120);
    expect(minutes(dubai("19:59"), { connected: false, due: dubai("20:00") })).toBe(120);
    expect(minutes(dubai("12:00"), { connected: false, downSince: dubai("11:50") })).toBe(20); // the owner's alert
    expect(minutes(dubai("12:40"), { connected: false, downSince: dubai("11:50") })).toBe(120);
  });

  it("closes the day at 20:00 Dubai", () => {
    expect(WhatsAppSchedule.lastClosing(dubai("19:59"))).toEqual(dubai("20:00", "02"));
    expect(WhatsAppSchedule.lastClosing(dubai("20:00"))).toEqual(dubai("20:00"));
    expect(WhatsAppSchedule.lastClosing(dubai("01:00", "04"))).toEqual(dubai("20:00"));
  });

  it("over many busy months: no reminder missed or late, and a small share of the 100 compute hours", () => {
    let seed = 7;
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const start = dubai("09:17", "01").getTime();
    const M = 60_000;
    let worstHours = 0;
    for (let month = 0; month < 40; month++) {
      const bookings = Array.from({ length: 150 }, () => {
        const made = start + random() * 27 * 1440 * M;
        const begins = new Date(made + (random() < 0.5 ? 180 + random() * 120 : 180 + random() * 4140) * M);
        return { made, plan: WhatsAppText.reminders(begins, new Date(made))[0], sentAt: 0 };
      });
      let at = start;
      let polls = 0;
      let awake = 0;
      let until = 0;
      while (at < start + 31 * 1440 * M) {
        let due: Date | null = null;
        for (const b of bookings) {
          if (b.sentAt || b.made > at) continue;
          const due_ = b.plan.notBefore;
          if (due_.getTime() <= at) {
            if (at < b.plan.expiresAt.getTime()) b.sentAt = at;
          } else if (due_.getTime() - at <= WhatsAppSchedule.LOOK_AHEAD_MINUTES * M && (!due || due_ < due)) due = due_;
        }
        awake += Math.max(0, at + (5 * M + 10_000) - Math.max(at, until));
        until = at + 5 * M + 10_000;
        polls++;
        at += WhatsAppSchedule.waitSeconds(new Date(at), { ...idle, lastScanAt: new Date(at), due }) * 1000;
      }
      expect(polls).toBeLessThan(800);
      for (const b of bookings) {
        expect(b.sentAt).toBeGreaterThan(0);
        expect(b.sentAt - b.plan.notBefore.getTime()).toBeLessThan(M);
      }
      worstHours = Math.max(worstHours, (awake / 3_600_000) * 0.25);
    }
    console.info(`idle gateway, worst month: ${worstHours.toFixed(1)} compute hours`);
    expect(worstHours).toBeLessThan(15);
  });
});
