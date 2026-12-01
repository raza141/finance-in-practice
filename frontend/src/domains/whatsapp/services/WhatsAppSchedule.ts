const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
// ponytail: Dubai is UTC+4 all year; use ZonedCalendar if the business zone ever gets daylight saving.
const DUBAI = 4 * HOUR;

/**
 * When the Mac gateway should poll next. Every poll keeps the database awake for at least 5 minutes of a
 * 100-hour monthly allowance, so it checks twice a day and otherwise wakes only for a queued reminder. Pure.
 */
export class WhatsAppSchedule {
  /** The two daily checks, in Dubai hours. A booking made between them is seen at the next one. */
  static readonly CHECK_HOURS = [9, 20] as const;
  /** The longest gap between checks (20:00 to 09:00). */
  static readonly CHECK_MINUTES = 13 * 60;
  /** Reminders are queued this far ahead, so the queue itself says when to wake. Longer than one gap. */
  static readonly LOOK_AHEAD_MINUTES = 14 * 60;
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

  /** The next daily check after `now`. */
  private static nextCheck(now: Date): number {
    return Math.min(...WhatsAppSchedule.CHECK_HOURS.map((h) => WhatsAppSchedule.next(now, h)));
  }

  /** The last day's close at or before `now`: documents issued up to then may go. */
  static lastClosing(now: Date): Date {
    return new Date(WhatsAppSchedule.next(now, WhatsAppSchedule.CLOSING_HOUR) - DAY);
  }

  /** The last daily check at or before `now`: a poll after it scans afresh. */
  static lastCheck(now: Date): Date {
    return new Date(Math.max(...WhatsAppSchedule.CHECK_HOURS.map((h) => WhatsAppSchedule.next(now, h) - DAY)));
  }

  /**
   * Seconds until the next poll. `due` is the earliest queued message still in the future when this poll began.
   * `downSince` is set while the number should be connected and isn't: one poll then sends the owner's alert.
   */
  static waitSeconds(
    now: Date,
    state: { connected: boolean; due: Date | null; scanFailed: boolean; downSince: Date | null; alertMinutes: number },
  ): number {
    const at = now.getTime();
    const times = [WhatsAppSchedule.nextCheck(now)];
    if (state.connected) {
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
