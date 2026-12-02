/** Locale-independent date labels (identical on server and client), UAE style: "Thu 8 Oct". */
export class TerminalFormat {
  private static readonly MONTHS = [
    "Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
  ];
  private static readonly WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

  /** "2026-10-08" -> "8 Oct" */
  static date(isoDate: string): string {
    const [, month, day] = isoDate.split("-");
    return `${Number(day)} ${TerminalFormat.MONTHS[Number(month) - 1]}`;
  }

  /** "2026-10-08" -> "Thu" */
  static weekday(isoDate: string): string {
    return TerminalFormat.WEEKDAYS[new Date(`${isoDate}T00:00:00Z`).getUTCDay()];
  }

  static slots(count: number): string {
    return `${count} ${count === 1 ? "time" : "times"}`;
  }
}
