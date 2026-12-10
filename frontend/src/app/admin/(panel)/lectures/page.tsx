import type { Metadata } from "next";

import { FIELD } from "@/domains/admin/components/FormField";
import { PageHeader } from "@/domains/admin/components/PageHeader";
import { PendingButton } from "@/domains/admin/components/PendingButton";
import { AdminAuth } from "@/domains/admin/server/AdminAuth";
import { syncLectures } from "@/domains/billing/actions/lectures";
import { createInvoiceFromLectures, createProforma } from "@/domains/billing/actions/proforma";
import { AddLectureForm } from "@/domains/billing/components/AddLectureForm";
import { LectureRow, LinkPair, hours } from "@/domains/billing/components/LectureViews";
import { LectureRepository } from "@/domains/billing/server/LectureRepository";
import { proformaProblem } from "@/domains/billing/services/ProformaBuilder";
import { LectureRules } from "@/domains/billing/services/LectureRules";
import type { Lecture } from "@/domains/billing/types";
import { ZonedCalendar } from "@/domains/booking/services/ZonedCalendar";
import { ServiceRepository } from "@/domains/catalogue/server/ServiceRepository";
import { AgreementRepository } from "@/domains/invoices/server/AgreementRepository";
import { ClientRepository } from "@/domains/invoices/server/ClientRepository";
import { InvoiceContract } from "@/domains/invoices/services/InvoiceContract";
import { InvoiceMath } from "@/domains/invoices/services/InvoiceMath";

export const metadata: Metadata = { title: "Lectures" };

const NOTICES: Record<string, { text: string; tone: "ok" | "warn" }> = {
  synced: { text: "Synced with the calendar.", tone: "ok" },
  "sync-failed": { text: "Couldn't read the calendar.", tone: "warn" },
  added: { text: "Lecture added.", tone: "ok" },
  "add-refused": { text: "Lecture not added.", tone: "warn" },
  "add-overlap": { text: "Lecture not added.", tone: "warn" },
  "rate-refused": { text: "Not saved.", tone: "warn" },
  saved: { text: "Saved.", tone: "ok" },
};
const ago = (at: Date) => {
  const minutes = Math.max(0, Math.round((Date.now() - at.getTime()) / 60_000));
  return minutes < 1
    ? "just now"
    : minutes < 60
      ? `${minutes} min ago`
      : minutes < 1440
        ? `${Math.round(minutes / 60)} h ago`
        : `${Math.round(minutes / 1440)} d ago`;
};
const SECTION = "mt-8";
const H2 = "text-lg";

/** Every lecture taught, from the calendar or typed by hand, and what is still unbilled. */
export default async function LecturesPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await AdminAuth.requireOwner();
  const query = await searchParams;
  const repo = LectureRepository.fromEnv();
  if (!repo) return <p className="text-muted">The database is not configured.</p>;
  const today = new ZonedCalendar(InvoiceContract.DEFAULT_TIME_ZONE).today();
  const month = typeof query.month === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(query.month) ? query.month : today.slice(0, 7);
  const notice = typeof query.notice === "string" ? NOTICES[query.notice] : undefined;
  const reason = typeof query.reason === "string" ? query.reason.slice(0, 200) : "";

  // Opening the page reads what the last sync left (it runs at login and on Sync now); it never calls the calendar itself.
  const settings = await repo.settings();

  const [all, clients, services, agreements] = await Promise.all([
    repo.since(settings.goLive),
    ClientRepository.fromEnv()?.all() ?? [],
    ServiceRepository.fromEnv()?.all() ?? [],
    AgreementRepository.fromEnv()?.active() ?? [],
  ]);
  const byId = new Map(all.map((l) => [l.id, l]));
  const reviews = all.filter((l) => l.needsReview);
  const needRate = all.filter((l) => LectureRules.billable({ ...l }) && l.rateMinor === null);
  // What can go on a proforma: taught lectures, billed cancellations, and upcoming booked ones (prepaid, left unticked).
  const unbilled = all.filter((l) => l.state === "unbilled" && l.billing === "per_lecture" && (l.delivery !== "delivered" || l.minutes > 0));
  const byClient = new Map<string, Lecture[]>();
  for (const l of unbilled) byClient.set(l.clientId, [...(byClient.get(l.clientId) ?? []), l]);
  const inMonth = all.filter((l) => LectureRules.dayOf(l.startsAt).startsWith(month));
  const duplicates = settings.attention.duplicates.flatMap((d) => {
    const manual = byId.get(d.manualId);
    return manual && !manual.bookingUid ? [{ manual, uid: d.uid, startsAt: new Date(d.startsAt) }] : [];
  });
  const unmatched = settings.attention.unmatched;
  const attention = reviews.length + duplicates.length + unmatched.length + needRate.length;
  const open = typeof query.notice === "string" && query.notice.startsWith("add-");

  return (
    <div className="max-w-5xl">
      <PageHeader
        title="Lectures"
        actions={
          <>
            <form action={syncLectures}>
              <PendingButton
                pendingLabel="Syncing…"
                className="inline-flex h-9 items-center rounded-md border border-line px-3.5 text-sm text-muted transition-colors hover:border-quant/50 hover:text-ink"
              >
                Sync now
              </PendingButton>
            </form>
            <AddLectureForm
              clients={clients.map((c) => {
                // The student's own hourly rate (agreement, else plan), as the ledger would price their lecture today.
                const rate = LectureRules.pricing(c, agreements, today).rate;
                return { id: c.id, name: c.name, rateMinor: rate?.unit === "hour" ? rate.minor : null };
              })}
              services={services.map((x) => ({ id: x.id, code: x.code, name: x.name, prices: x.prices }))}
              today={today}
              groupRate={InvoiceMath.majorInput(settings.groupRateMinor)}
              open={open}
              message={notice ? `${notice.text} ${reason}`.trim() : undefined}
            />
          </>
        }
      />
      <p className={`mt-4 text-xs ${settings.lastSyncError ? "text-red-300" : "text-muted"}`}>
        {settings.lastSyncError ?? (settings.lastSyncAt ? `Synced ${ago(settings.lastSyncAt)}` : "Not synced yet")} · counting from {settings.goLive}
      </p>
      {notice && !open && (
        <p role="status" className={`mt-4 text-sm ${notice.tone === "warn" ? "text-gold" : "text-ink"}`}>
          {notice.text} {reason}
        </p>
      )}

      {attention > 0 && (
        <section className={SECTION}>
          <h2 className={H2}>
            Needs you <span className="text-gold tabular-nums">{attention}</span>
          </h2>
          {reviews.length > 0 && (
            <ul className="mt-2 divide-y divide-line/60">
              {reviews.map((l) => (
                <LectureRow key={l.id} l={l} />
              ))}
            </ul>
          )}
          {duplicates.length > 0 && (
            <>
              <h3 className="mt-5 text-sm text-muted">Possible duplicates</h3>
              <ul className="mt-1 divide-y divide-line/60">
                {duplicates.map((d) => (
                  <LinkPair key={d.manual.id + d.uid} manual={d.manual} uid={d.uid} startsAt={d.startsAt} />
                ))}
              </ul>
            </>
          )}
          {unmatched.length > 0 && (
            <>
              <h3 className="mt-5 text-sm text-muted">Bookings from someone who isn&rsquo;t a client</h3>
              <ul className="mt-1 divide-y divide-line/60 text-sm">
                {unmatched.map((u) => (
                  <li key={u.uid + u.email} className="py-2 text-ink">
                    {u.name} · {u.email}{" "}
                    <span className="text-muted">
                      · {new Date(u.start).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: InvoiceContract.DEFAULT_TIME_ZONE })}
                    </span>
                  </li>
                ))}
              </ul>
            </>
          )}
          {needRate.length > 0 && (
            <>
              <h3 className="mt-5 text-sm text-muted">Needs a rate</h3>
              <ul className="mt-1 divide-y divide-line/60">
                {needRate.map((l) => (
                  <LectureRow key={l.id} l={l} />
                ))}
              </ul>
            </>
          )}
        </section>
      )}

      <section className={SECTION}>
        <h2 className={H2}>Not on a proforma yet</h2>
        {byClient.size === 0 ? (
          <p className="mt-2 text-sm text-muted">Nothing waiting.</p>
        ) : (
          <div className="mt-2 divide-y divide-line/60">
            {[...byClient.entries()].map(([clientId, list]) => {
              const totals = new Map<string, number>();
              for (const l of list)
                if (l.amountMinor !== null && l.currency && LectureRules.billable(l)) totals.set(l.currency, (totals.get(l.currency) ?? 0) + l.amountMinor);
              return (
                <details key={clientId} className="py-2.5">
                  <summary className="flex cursor-pointer flex-wrap items-center justify-between gap-3 text-sm">
                    <span className="text-ink">{list[0].clientName}</span>
                    <span className="tabular-nums text-ink">
                      {hours(list.filter((l) => LectureRules.billable(l)).reduce((sum, l) => sum + l.minutes, 0))} ·{" "}
                      {totals.size ? [...totals].map(([c, m]) => InvoiceMath.money(m, c as Lecture["currency"] & string)).join(" + ") : "–"}
                    </span>
                  </summary>
                  <ul className="mt-2 divide-y divide-line/60 pl-4">
                    {list.map((l) => (
                      <LectureRow
                        key={l.id}
                        l={l}
                        showStudent={false}
                        pick={proformaProblem(l) === null ? { form: `bill-${clientId}`, checked: l.delivery !== "scheduled" } : undefined}
                      />
                    ))}
                  </ul>
                  <form id={`bill-${clientId}`} action={createProforma} className="mt-3 pl-4">
                    <input type="hidden" name="clientId" value={clientId} />
                    <PendingButton
                      pendingLabel="Creating…"
                      className="inline-flex h-9 items-center rounded-md border border-line px-3.5 text-sm text-muted transition-colors hover:border-quant/50 hover:text-ink"
                    >
                      Create proforma
                    </PendingButton>{" "}
                    <PendingButton
                      formAction={createInvoiceFromLectures}
                      pendingLabel="Creating…"
                      className="inline-flex h-9 items-center rounded-md border border-line px-3.5 text-sm text-muted transition-colors hover:border-quant/50 hover:text-ink"
                    >
                      Create invoice
                    </PendingButton>
                  </form>
                </details>
              );
            })}
          </div>
        )}
      </section>

      <section className={SECTION}>
        <div className="flex flex-wrap items-end justify-between gap-3">
          <h2 className={H2}>
            All lectures{" "}
            <span className="text-sm text-muted tabular-nums">
              {hours(inMonth.filter((l) => l.delivery === "delivered").reduce((s, l) => s + l.minutes, 0))} taught
            </span>
          </h2>
          <form className="flex items-end gap-2">
            <input name="month" type="month" defaultValue={month} aria-label="Month" className={`${FIELD} !mt-0 h-9 !py-1.5`} />
            <button type="submit" className="h-9 rounded-md border border-line px-3 text-sm text-muted hover:text-ink">
              Show
            </button>
          </form>
        </div>
        {inMonth.length === 0 ? (
          <p className="mt-2 text-sm text-muted">No lectures this month.</p>
        ) : (
          <ul className="mt-2 divide-y divide-line/60">
            {inMonth.map((l) => (
              <LectureRow key={l.id} l={l} />
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
