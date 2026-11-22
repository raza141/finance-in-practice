import { WhatsAppText } from "./WhatsAppText";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
// ponytail: Dubai is UTC+4 all year; use ZonedCalendar if the business zone ever gets daylight saving.
const DUBAI = 4 * HOUR;

/**
 * When the Mac gateway should poll next. Every poll keeps the database awake for at least 5 minutes of a
 * 100-hour monthly allowance, so it polls on the few moments that matter instead of every minute. Pure.
 */
export class WhatsAppSchedule {
  /** The longest gap. Must stay at or under 2 hours: reminders need a booking made 3 hours ahead and go 1 hour before. */
  static readonly CHECK_MINUTES = 120;
  /** Reminders are queued this far ahead, so the queue itself says when to wake. Longer than one gap. */
  static readonly LOOK_AHEAD_MINUTES = 150;
  /** After a failed booking scan: sooner, or a reminder could be missed. */
  static readonly RETRY_MINUTES = 30;
  /** Invoices and receipts go once a day, at this hour in Dubai. */
  static readonly CLOSING_HOUR = 20;
  private static readonly FLOOR_SECONDS = 30;

  /** The first `hour`:00 in Dubai after `now`. */
  private static next(now: Date, hour: number): number {
    const local = now.getTime() + DUBAI;
    const today = Math.floor(local / DAY) * DAY + hour * HOUR;
    return (today > local ? today : today + DAY) - DUBAI;
  }

  /** The last day's close at or before `now`: documents issued up to then may go. */
  static lastClosing(now: Date): Date {
    return new Date(WhatsAppSchedule.next(now, WhatsAppSchedule.CLOSING_HOUR) - DAY);
  }

  /**
   * Seconds until the next poll. `due` is the earliest queued message still in the future when this poll began.
   * `downSince` is set while the number should be connected and isn't: one poll then sends the owner's alert.
   */
  static waitSeconds(
    now: Date,
    state: { connected: boolean; lastScanAt: Date | null; due: Date | null; scanFailed: boolean; downSince: Date | null; alertMinutes: number },
  ): number {
    const at = now.getTime();
    const gap = WhatsAppSchedule.CHECK_MINUTES * MINUTE;
    const times = [at + gap];
    if (state.connected) {
      times.push(WhatsAppSchedule.next(now, WhatsAppSchedule.CLOSING_HOUR), WhatsAppSchedule.next(now, WhatsAppText.QUIET_UNTIL));
      // Counted from the last scan: a follow-up poll after a send doesn't scan, and mustn't stretch the gap.
      if (state.lastScanAt && state.lastScanAt.getTime() + gap > at) times.push(state.lastScanAt.getTime() + gap);
      if (state.due) times.push(state.due.getTime());
      if (state.scanFailed) times.push(at + WhatsAppSchedule.RETRY_MINUTES * MINUTE);
    } else if (state.downSince) {
      const alert = state.downSince.getTime() + state.alertMinutes * MINUTE;
      if (alert > at) times.push(alert);
    }
    // A second past, so what is due is due when the poll lands.
    return Math.max(WhatsAppSchedule.FLOOR_SECONDS, Math.ceil((Math.min(...times) - at) / 1000) + 1);
  }
}
