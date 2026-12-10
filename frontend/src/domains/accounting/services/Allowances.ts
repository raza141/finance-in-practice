import { createHash } from "node:crypto";

import type { Currency } from "@/domains/invoices/types";
import { AgreementPeriod } from "@/domains/students/services/AgreementPeriod";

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
  /** The end date is the agreed one (not an early replacement), so a monthly fee's cut last month is charged by days. */
  byDays?: boolean;
  /** Replaced by another package: the window ends then, and what became of the hours left (null: forfeited). */
  lapse?: "forfeit" | "credit" | "rollover" | null;
  /** The package this one took the unused hours of (rolled over): what was left of it is added here, so the sale charges only the price but the hours and value used up here include it. */
  rolledFrom?: string | null;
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
  priceMinor: number;
}

interface Consumed {
  total: number;
  value: number;
  used: number;
  earned: number;
  releases: Source[];
  covered: Usage["lectures"];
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
        windows.push({ id: pot.id, pot, start: pot.startsOn, end: pot.endsOn, priceMinor: pot.priceMinor });
        continue;
      }
      // Periods run from the start day: 15 Dec to 14 Jan, then 15 Jan to 14 Feb.
      for (let k = 0; ; k++) {
        const start = addMonths(pot.startsOn, k);
        if (start > today || (pot.endsOn && start > pot.endsOn)) break;
        const lastDay = new Date(Date.parse(`${addMonths(pot.startsOn, k + 1)}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10);
        const end = pot.endsOn && pot.endsOn < lastDay ? pot.endsOn : lastDay;
        const priceMinor = pot.byDays ? AgreementPeriod.fee({ ...pot, rateMinor: pot.priceMinor }, { index: k, start, end }).minor : pot.priceMinor;
        windows.push({ id: uuidOf(`${pot.id}:${start}`), pot, start, end, priceMinor });
      }
    }
    // Which period each lecture falls in depends on dates only.
    const inWindow = new Map<string, Taught[]>();
    for (const t of [...taught].sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id))) {
      const w = windows
        .filter((x) => x.pot.clientId === t.clientId && x.start <= t.date && (!x.end || t.date <= x.end))
        .sort((a, b) => b.start.localeCompare(a.start))[0];
      if (w && t.minutes > 0) inWindow.set(w.id, [...(inWindow.get(w.id) ?? []), t]);
    }
    const byPot = new Map(pots.map((p) => [p.id, p]));
    const memo = new Map<string, Consumed>();
    /** What a rolled-over package brings: what was left of the package it replaced (its last period), including anything that one had brought. */
    const carried = (pot: Pot, w: Window): { minor: number; minutes: number } => {
      const from = pot.rolledFrom ? byPot.get(pot.rolledFrom) : undefined;
      if (!from || w.start !== pot.startsOn) return { minor: 0, minutes: 0 };
      const last = windows.filter((x) => x.pot.id === from.id).sort((a, b) => b.start.localeCompare(a.start))[0];
      if (!last) return { minor: 0, minutes: 0 };
      const c = consume(last);
      return { minor: Math.max(c.value - c.earned, 0), minutes: Math.max(c.total - c.used, 0) };
    };
    const consume = (w: Window): Consumed => {
      const known = memo.get(w.id);
      if (known) return known;
      const carry = carried(w.pot, w);
      const total = w.pot.hours * 60 + carry.minutes;
      const value = w.priceMinor + carry.minor;
      let used = 0;
      let earned = 0;
      const releases: Source[] = [];
      const covered: Usage["lectures"] = [];
      for (const t of inWindow.get(w.id) ?? []) {
        const left = total - used;
        const minutes = Math.min(t.minutes, Math.max(left, 0));
        covered.push({ id: t.id, date: t.date, minutes: t.minutes, coveredMinutes: minutes });
        if (minutes <= 0) continue;
        // the last hour earns exactly what is left, so the pieces add up to the whole
        const amount = left - minutes === 0 ? value - earned : Math.round((value * minutes) / total);
        used += minutes;
        earned += amount;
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
      const done = { total, value, used, earned, releases, covered };
      memo.set(w.id, done);
      return done;
    };
    return { windows, consume };
  }

  /** What each package period holds and has used, for a statement and for deciding what is left when a package is replaced. */
  static usage(pots: readonly Pot[], taught: readonly Taught[], today: string): Usage[] {
    const { windows, consume } = Allowances.run(pots, taught, today);
    return windows.map((w) => {
      const c = consume(w);
      return {
        id: w.id,
        clientId: w.pot.clientId,
        label: w.pot.label,
        start: w.start,
        end: w.end,
        totalMinutes: c.total,
        usedMinutes: c.used,
        valueMinor: c.value,
        earnedMinor: c.earned,
        lectures: c.covered,
      };
    });
  }

  static of(pots: readonly Pot[], taught: readonly Taught[], today: string): Source[] {
    const { windows, consume } = Allowances.run(pots, taught, today);
    const out: Source[] = [];
    for (const w of windows) {
      out.push({
        kind: "package",
        id: w.id,
        clientId: w.pot.clientId,
        currency: w.pot.currency,
        date: w.start,
        amountMinor: w.priceMinor,
        memo: `Package ${w.pot.label}`.slice(0, 200),
        description: `${w.pot.label}: ${w.pot.hours} hours`,
        revenueAccount: ACCOUNT.DEFERRED,
      });
    }
    for (const w of windows) out.push(...consume(w).releases);
    for (const w of windows) {
      // A package replaced early closes at once; one that simply runs out lapses the day after its end. Hours carried to a new package stay in Deferred revenue.
      const closed = w.pot.lapse != null;
      if (!w.end || (w.end >= today && !closed) || w.pot.lapse === "rollover") continue;
      const c = consume(w);
      const rest = c.value - c.earned;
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
