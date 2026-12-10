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

/** A stable uuid from a text, so a month of a monthly fee keeps one id across syncs. */
const uuidOf = (text: string) =>
  createHash("md5")
    .update(text)
    .digest("hex")
    .replace(/^(.{8})(.{4})(.{4})(.{4})(.{12}).*$/, "$1-$2-$3-$4-$5");
const monthEnd = (month: string) => new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0)).toISOString().slice(0, 10);

/**
 * Money taken for hours not yet taught is a liability (Deferred revenue), earned as the hours are used and the rest earned when the hours lapse:
 *   sale of a package / a month's fee   Dr Accounts receivable / Cr Deferred revenue          (the student's account, like any charge)
 *   each lecture taught inside it       Dr Deferred revenue / Cr Tutoring fees                 (price / hours, per hour taught)
 *   the package expires / the month ends Dr Deferred revenue / Cr Cancellation fees and expired hours   (what is left)
 * Hours taught beyond the package are free: nothing more is earned. A package with no expiry never lapses. Pure: the same inputs give the same sources.
 */
export class Allowances {
  static of(pots: readonly Pot[], taught: readonly Taught[], today: string): Source[] {
    const windows: Window[] = [];
    for (const pot of pots) {
      if (!pot.monthly) {
        windows.push({ id: pot.id, pot, start: pot.startsOn, end: pot.endsOn });
        continue;
      }
      const last = (pot.endsOn && pot.endsOn < today ? pot.endsOn : today).slice(0, 7);
      for (let m = pot.startsOn.slice(0, 7); m <= last; m = new Date(Date.UTC(Number(m.slice(0, 4)), Number(m.slice(5, 7)), 1)).toISOString().slice(0, 7)) {
        const start = m === pot.startsOn.slice(0, 7) ? pot.startsOn : `${m}-01`;
        const end = pot.endsOn && pot.endsOn < monthEnd(m) ? pot.endsOn : monthEnd(m);
        windows.push({ id: uuidOf(`${pot.id}:${m}`), pot, start, end });
      }
    }
    const out: Source[] = [];
    const used = new Map<string, number>(); // window id -> minutes
    const earned = new Map<string, number>(); // window id -> released minor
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
    for (const t of [...taught].sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id))) {
      const w = windows
        .filter((x) => x.pot.clientId === t.clientId && x.start <= t.date && (!x.end || t.date <= x.end))
        .sort((a, b) => b.start.localeCompare(a.start))[0];
      if (!w || t.minutes <= 0) continue;
      const total = w.pot.hours * 60;
      const left = total - (used.get(w.id) ?? 0);
      const minutes = Math.min(t.minutes, left);
      if (minutes <= 0) continue;
      const before = earned.get(w.id) ?? 0;
      const amount = left - minutes === 0 ? w.pot.priceMinor - before : Math.round((w.pot.priceMinor * minutes) / total);
      used.set(w.id, (used.get(w.id) ?? 0) + minutes);
      earned.set(w.id, before + amount);
      out.push({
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
    for (const w of windows) {
      if (!w.end || w.end >= today) continue;
      const rest = w.pot.priceMinor - (earned.get(w.id) ?? 0);
      if (rest <= 0) continue;
      out.push({
        kind: "expiry",
        id: w.id,
        clientId: w.pot.clientId,
        currency: w.pot.currency,
        date: w.end,
        amountMinor: rest,
        memo: `Unused hours expired: ${w.pot.label}`.slice(0, 200),
        revenueAccount: ACCOUNT.CANCELLATION_FEES,
      });
    }
    return out;
  }
}
