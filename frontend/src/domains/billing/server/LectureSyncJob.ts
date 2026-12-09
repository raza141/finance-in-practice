import "server-only";

import { siteConfig } from "@/core/config/site";
import { CalComClient } from "@/domains/booking/server/CalComClient";
import { AgreementRepository } from "@/domains/invoices/server/AgreementRepository";
import { ClientRepository } from "@/domains/invoices/server/ClientRepository";

import { LectureSync, type SyncPlan } from "../services/LectureSync";
import { LectureRepository } from "./LectureRepository";

export interface SyncReport {
  plan: SyncPlan;
  /** Set when Cal.com couldn't be read: the ledger was left as it was. */
  error: string | null;
}

/** Reads Cal.com, plans the changes (LectureSync) and applies them. Runs when the lectures page opens or the owner presses Sync; no cron. */
export class LectureSyncJob {
  /** Syncs at most this often when the page merely opens. */
  static readonly STALE_MS = 5 * 60_000;

  static isStale(lastSyncAt: Date | null, now: Date = new Date()): boolean {
    return !lastSyncAt || now.getTime() - lastSyncAt.getTime() > LectureSyncJob.STALE_MS;
  }

  /** `apply: false` only plans: the page uses it to show what still needs the owner without writing anything. */
  static async run({ apply, now = new Date() }: { apply: boolean; now?: Date }): Promise<SyncReport> {
    const lectures = LectureRepository.fromEnv();
    const clients = ClientRepository.fromEnv();
    const agreements = AgreementRepository.fromEnv();
    const empty: SyncPlan = { updates: [], inserts: [], moves: [], duplicates: [], unmatched: [] };
    if (!lectures || !clients || !agreements) return { plan: empty, error: "The database is not configured." };
    const settings = await lectures.settings();
    const cal = CalComClient.fromEnv(process.env, siteConfig.studentBooking.eventSlug);
    let bookings;
    try {
      if (!cal) throw new Error("Cal.com is not configured.");
      // ponytail: one Cal.com page of 250 bookings from go-live on; if a window ever fills it, split it (Cal.com's skip isn't verified).
      bookings = await cal.bookings(`${settings.goLive}T00:00:00+04:00`, new Date(now.getTime() + 30 * 86_400_000).toISOString());
      if (bookings.length >= 250) throw new Error("More than 250 bookings since go-live: split the window.");
    } catch (error) {
      console.error("[lectures] Cal.com read failed", error);
      const message = error instanceof Error ? error.message : "Cal.com could not be read.";
      if (apply) await lectures.stampSync(message);
      return { plan: empty, error: message };
    }
    const [clientList, agreementList, logs, existing, corrections] = await Promise.all([
      clients.all(),
      agreements.active(),
      lectures.unlinkedLogs(settings.goLive),
      lectures.since(settings.goLive),
      lectures.corrections(bookings.map((b) => b.uid)),
    ]);
    const plan = LectureSync.plan({
      bookings,
      clients: clientList,
      agreements: agreementList,
      corrections,
      logs,
      existing,
      freeSlug: process.env.NEXT_PUBLIC_CAL_LINK?.split("/")[1]?.trim(),
      now,
    });
    if (apply) {
      for (const move of plan.moves) await lectures.moveUid(move.clientId, move.from, move.to);
      for (const draft of plan.inserts) await lectures.insert(draft, "sync");
      for (const u of plan.updates) await lectures.applySync(u.existing, u.draft, u.review);
      await lectures.stampSync(null);
    }
    return { plan, error: null };
  }
}
