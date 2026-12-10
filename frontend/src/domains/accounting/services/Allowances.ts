import { createHash } from "node:crypto";

import type { Currency } from "@/domains/invoices/types";

import { ACCOUNT, type Source } from "../types";

/** A package sold (or a monthly fee): what was agreed, for how long. `monthly`: the same fee and hours renew every calendar month. */
export interface Pot {
  id: string;
  clientId: string;
  currency: Currency;
  label: string;
  priceMinor: number;
  hours: number;
  startsOn: string;
  endsOn: string | null;
  monthly: boolean;
  /** Replaced by another package: the window ends then, and what became of the hours left (null: forfeited). */
  lapse?: "forfeit" | "credit" | "rollover" | null;
  /** Hours and value carried over from the package this one replaced: the sale charges only the price, but both are used up here. */
  carriedMinor?: number;
  carriedMinutes?: number;
}

/** A lecture taught inside a package (it has no charge of its own). */
export interface Taught {
  id: string;
  clientId: string;
  date: string;
  minutes: number;
}

interface Window {
  id: string;
  pot: Pot;
  start: string;
  end: string | null;
}

/** One period of a package as it stands: its hours, what has been used, and the lectures taught inside it. */
export interface Usage {
  id: string;
  clientId: string;
  label: string;
  start: string;
  end: string | null;
  totalMinutes: number;
  usedMinutes: number;
  /** What the window is worth to earn (price plus anything carried over) and what the hours taught so far have earned. */
  valueMinor: number;
  earnedMinor: number;
  lectures: {
    id: string;
    date: string;
    minutes: number;
    coveredMinutes: number;
  }[];
}

/** A stable uuid from a text, so a month of a monthly fee keeps one id across syncs. */
const uuidOf = (text: string) =>
  createHash("md5")
    .update(text)
    .digest("hex")
    .replace(/^(.{8})(.{4})(.{4})(.{4})(.{12}).*$/, "$1-$2-$3-$4-$5");
/** The same day of the month, k months later (the last day when the month is shorter). */
const addMonths = (date: string, k: number) => {
  const total = Number(date.slice(0, 4)) * 12 + Number(date.slice(5, 7)) - 1 + k;
  const [y, m] = [Math.floor(total / 12), (total % 12) + 1];
  const day = Math.min(Number(date.slice(8, 10)), new Date(Date.UTC(y, m, 0)).getUTCDate());
  return `${y}-${String(m).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
};

/**
 * Money taken for hours not yet taught is a liability (Deferred revenue), earned as the hours are used and the rest earned when the hours lapse:
 *   sale of a package / a month's fee   Dr Accounts receivable / Cr Deferred revenue          (the student's account, like any charge)
 *   each lecture taught inside it       Dr Deferred revenue / Cr Tutoring fees                 (price / hours, per hour taught)
 *   the package expires / the month ends Dr Deferred revenue / Cr Cancellation fees and expired hours   (what is left)
 * Hours taught beyond the package are free: nothing more is earned. A package with no expiry never lapses. Pure: the same inputs give the same sources.
 */
export class Allowances {
  /** Every period of every package, and how the lectures taught fall into them. */
  private static run(pots: readonly Pot[], taught: readonly Taught[], today: string) {
    const windows: Window[] = [];
    for (const pot of pots) {
      if (!pot.monthly) {
        windows.push({ id: pot.id, pot, start: pot.startsOn, end: pot.endsOn });
        continue;
      }
      // Periods run from the start day: 15 Dec to 14 Jan, then 15 Jan to 14 Feb.
      for (let k = 0; ; k++) {
        const start = addMonths(pot.startsOn, k);
        if (start > today || (pot.endsOn && start > pot.endsOn)) break;
        const lastDay = new Date(Date.parse(`${addMonths(pot.startsOn, k + 1)}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10);
        const end = pot.endsOn && pot.endsOn < lastDay ? pot.endsOn : lastDay;
        windows.push({ id: uuidOf(`${pot.id}:${start}`), pot, start, end });
      }
    }
    const value = (w: Window) => w.pot.priceMinor + (w.pot.carriedMinor ?? 0);
    const minutesOf = (w: Window) => w.pot.hours * 60 + (w.pot.carriedMinutes ?? 0);
    const used = new Map<string, number>(); // window id -> minutes
    const earned = new Map<string, number>(); // window id -> released minor
    const covered = new Map<string, Usage["lectures"]>();
    const releases: Source[] = [];
    for (const t of [...taught].sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id))) {
      const w = windows
        .filter((x) => x.pot.clientId === t.clientId && x.start <= t.date && (!x.end || t.date <= x.end))
        .sort((a, b) => b.start.localeCompare(a.start))[0];
      if (!w || t.minutes <= 0) continue;
      const total = minutesOf(w);
      const left = total - (used.get(w.id) ?? 0);
      const minutes = Math.min(t.minutes, Math.max(left, 0));
      covered.set(w.id, [...(covered.get(w.id) ?? []), { id: t.id, date: t.date, minutes: t.minutes, coveredMinutes: minutes }]);
      if (minutes <= 0) continue;
      const before = earned.get(w.id) ?? 0;
      const amount = left - minutes === 0 ? value(w) - before : Math.round((value(w) * minutes) / total);
      used.set(w.id, (used.get(w.id) ?? 0) + minutes);
      earned.set(w.id, before + amount);
      releases.push({
        kind: "release",
        id: t.id,
        clientId: t.clientId,
        currency: w.pot.currency,
        date: t.date,
        amountMinor: amount,
        memo: `Hours used: ${w.pot.label}`.slice(0, 200),
        revenueAccount: ACCOUNT.REVENUE,
      });
    }
    return { windows, used, earned, covered, releases, value, minutesOf };
  }

  /** What each package period holds and has used, for a statement and for deciding what is left when a package is replaced. */
  static usage(pots: readonly Pot[], taught: readonly Taught[], today: string): Usage[] {
    const { windows, used, earned, covered, value, minutesOf } = Allowances.run(pots, taught, today);
    return windows.map((w) => ({
      id: w.id,
      clientId: w.pot.clientId,
      label: w.pot.label,
      start: w.start,
      end: w.end,
      totalMinutes: minutesOf(w),
      usedMinutes: used.get(w.id) ?? 0,
      valueMinor: value(w),
      earnedMinor: earned.get(w.id) ?? 0,
      lectures: covered.get(w.id) ?? [],
    }));
  }

  static of(pots: readonly Pot[], taught: readonly Taught[], today: string): Source[] {
    const { windows, earned, releases, value } = Allowances.run(pots, taught, today);
    const out: Source[] = [];
    for (const w of windows) {
      out.push({
        kind: "package",
        id: w.id,
        clientId: w.pot.clientId,
        currency: w.pot.currency,
        date: w.start,
        amountMinor: w.pot.priceMinor,
        memo: `Package ${w.pot.label}`.slice(0, 200),
        description: `${w.pot.label}: ${w.pot.hours} hours`,
        revenueAccount: ACCOUNT.DEFERRED,
      });
    }
    out.push(...releases);
    for (const w of windows) {
      // A package replaced early closes at once; one that simply runs out lapses the day after its end. Hours carried to a new package stay in Deferred revenue.
      const closed = w.pot.lapse != null;
      if (!w.end || (w.end >= today && !closed) || w.pot.lapse === "rollover") continue;
      const rest = value(w) - (earned.get(w.id) ?? 0);
      if (rest <= 0) continue;
      out.push({
        kind: "expiry",
        id: w.id,
        clientId: w.pot.clientId,
        currency: w.pot.currency,
        date: w.end,
        amountMinor: rest,
        memo: `${w.pot.lapse === "credit" ? "Unused hours credited" : "Unused hours expired"}: ${w.pot.label}`.slice(0, 200),
        description: w.pot.lapse === "credit" ? `Unused hours of ${w.pot.label} credited to your account` : undefined,
        revenueAccount: ACCOUNT.CANCELLATION_FEES,
        ...(w.pot.lapse === "credit" ? { toCredit: true } : {}),
      });
    }
    return out;
  }
}
