import "server-only";

import { ZonedCalendar } from "@/domains/booking/services/ZonedCalendar";
import { LectureRepository } from "@/domains/billing/server/LectureRepository";
import { LectureSyncJob, type SyncReport } from "@/domains/billing/server/LectureSyncJob";
import { InvoiceContract } from "@/domains/invoices/services/InvoiceContract";

import { JournalRepository } from "./JournalRepository";

/** The one sync: the calendar into the lecture ledger, then the journal up to date with invoices and payments. Runs at admin login and on Sync now; nothing else. */
export class BooksSync {
  /** Just the journal, after something the owner did (a lecture added, a payment received) so the books are right straight away. Never throws. */
  static async journal(): Promise<void> {
    try {
      await JournalRepository.fromEnv()?.sync(new ZonedCalendar(InvoiceContract.DEFAULT_TIME_ZONE).today());
    } catch (error) {
      console.error("[books] journal sync failed", error);
    }
  }

  static async run(): Promise<SyncReport> {
    await LectureRepository.fromEnv()?.releaseVoided();
    const report = await LectureSyncJob.run({ apply: true });
    try {
      await JournalRepository.fromEnv()?.sync(new ZonedCalendar(InvoiceContract.DEFAULT_TIME_ZONE).today());
    } catch (error) {
      console.error("[books] journal sync failed", error);
    }
    return report;
  }
}
