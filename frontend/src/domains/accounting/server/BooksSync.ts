import "server-only";

import { ZonedCalendar } from "@/domains/booking/services/ZonedCalendar";
import { LectureSyncJob, type SyncReport } from "@/domains/billing/server/LectureSyncJob";
import { InvoiceContract } from "@/domains/invoices/services/InvoiceContract";

import { JournalRepository } from "./JournalRepository";

/** The one sync: the calendar into the lecture ledger, then the journal up to date with invoices and payments. Runs at admin login and on Sync now; nothing else. */
export class BooksSync {
  static async run(): Promise<SyncReport> {
    const report = await LectureSyncJob.run({ apply: true });
    try {
      await JournalRepository.fromEnv()?.sync(new ZonedCalendar(InvoiceContract.DEFAULT_TIME_ZONE).today());
    } catch (error) {
      console.error("[books] journal sync failed", error);
    }
    return report;
  }
}
