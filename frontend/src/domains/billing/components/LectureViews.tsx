import { FIELD } from "@/domains/admin/components/FormField";
import { PendingButton } from "@/domains/admin/components/PendingButton";
import { InvoiceContract } from "@/domains/invoices/services/InvoiceContract";
import { InvoiceMath } from "@/domains/invoices/services/InvoiceMath";

import { billCancelled, keepAsBilled, linkLecture, removeLecture, setLectureRate } from "../actions/lectures";
import type { Lecture } from "../types";

const WHEN = new Intl.DateTimeFormat("en-GB", {
  weekday: "short",
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: InvoiceContract.DEFAULT_TIME_ZONE,
});
export const hours = (minutes: number) => `${Math.round((minutes / 60) * 100) / 100} h`;
const SMALL = "h-8 rounded-md border border-line px-2.5 text-xs text-muted hover:text-ink";
const LINK = "text-xs text-red-300/90 hover:underline";
const hidden = (name: string, value: string) => <input type="hidden" name={name} value={value} />;

export function money(l: Pick<Lecture, "amountMinor" | "currency">): string {
  return l.amountMinor !== null && l.currency ? InvoiceMath.money(l.amountMinor, l.currency) : "Needs rate";
}

/** What the lecture is, in words: only what isn't the usual (a delivered one-on-one says nothing). */
function tags(l: Lecture): string {
  return [
    l.kind === "group" ? "Group" : "",
    l.delivery === "cancelled" ? "Cancelled" : l.delivery === "no_show" ? "No-show" : l.delivery === "scheduled" ? "Upcoming" : "",
    l.source === "manual" ? "Typed by hand" : "",
    l.billing === "covered" ? "In monthly fee or package" : l.billing === "free" ? "Free" : "",
    l.state === "on_proforma" ? "On proforma" : l.state === "invoiced" ? "Invoiced" : l.state === "written_off" ? "Written off" : "",
  ]
    .filter(Boolean)
    .join(" · ");
}

/** One lecture with the few things the owner can still do to it. */
export function LectureRow({ l, showStudent = true, pick }: { l: Lecture; showStudent?: boolean; pick?: { form: string; checked: boolean } }) {
  const open = l.state === "unbilled" || l.state === "covered";
  const cancelledLike = l.delivery === "cancelled" || l.delivery === "no_show";
  const needsRate = l.state === "unbilled" && l.billing === "per_lecture" && l.rateMinor === null && (!cancelledLike || l.billCancelled);
  return (
    <li className="py-2.5 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <span className="text-ink">
          {pick && (
            <input
              type="checkbox"
              name="lecture"
              value={l.id}
              form={pick.form}
              defaultChecked={pick.checked}
              aria-label="Include in the proforma"
              className="mr-3 align-middle"
            />
          )}
          {WHEN.format(l.startsAt)}
          {showStudent && <span> · {l.clientName}</span>}
          <span className="tabular-nums"> · {hours(l.minutes)}</span>
          {tags(l) && <span className="text-muted"> · {tags(l)}</span>}
        </span>
        <span className="flex items-center gap-3 tabular-nums">
          <span className={needsRate ? "text-gold" : l.billing === "covered" ? "text-muted" : "text-ink"}>{l.billing === "covered" ? "–" : money(l)}</span>
          {open && l.source === "manual" && (
            <form action={removeLecture}>
              {hidden("id", l.id)}
              <PendingButton pendingLabel="Removing…" className={LINK}>
                Remove
              </PendingButton>
            </form>
          )}
        </span>
      </div>
      {l.state === "unbilled" && cancelledLike && (
        <form action={billCancelled} className="mt-1.5 flex flex-wrap items-center gap-2">
          {hidden("id", l.id)}
          {l.billCancelled ? (
            <>
              {hidden("bill", "no")}
              <PendingButton pendingLabel="Saving…" className={SMALL}>
                Don&rsquo;t bill it
              </PendingButton>
            </>
          ) : (
            <>
              {hidden("bill", "yes")}
              <input name="amount" inputMode="decimal" placeholder="Amount" aria-label="Amount to bill" className={`${FIELD} !mt-0 h-8 !w-28 !py-0 text-xs`} />
              <PendingButton pendingLabel="Saving…" className={SMALL}>
                Bill it
              </PendingButton>
            </>
          )}
        </form>
      )}
      {needsRate && !cancelledLike && (
        <form action={setLectureRate} className="mt-1.5 flex flex-wrap items-center gap-2">
          {hidden("id", l.id)}
          <input name="rate" inputMode="decimal" placeholder="Rate" aria-label="Rate per hour" className={`${FIELD} !mt-0 h-8 !w-24 !py-0 text-xs`} />
          <select name="unit" aria-label="Per" className={`${FIELD} !mt-0 h-8 !w-28 !py-0 text-xs`} defaultValue="hour">
            <option value="hour">per hour</option>
            <option value="session">per lecture</option>
          </select>
          <PendingButton pendingLabel="Saving…" className={SMALL}>
            Set rate
          </PendingButton>
        </form>
      )}
      {l.needsReview && (
        <form action={keepAsBilled} className="mt-1.5 flex flex-wrap items-center gap-3">
          {hidden("id", l.id)}
          <span className="text-xs text-gold">Changed after billing: {l.needsReview}</span>
          <PendingButton pendingLabel="Saving…" className={SMALL}>
            Keep as billed
          </PendingButton>
        </form>
      )}
    </li>
  );
}

export function LinkPair({ manual, uid, startsAt }: { manual: Lecture; uid: string; startsAt: Date }) {
  return (
    <li className="flex flex-wrap items-center justify-between gap-3 py-2.5 text-sm">
      <span className="text-ink">
        {manual.clientName} · typed {WHEN.format(manual.startsAt)} ({hours(manual.minutes)}){" "}
        <span className="text-muted">· calendar {WHEN.format(startsAt)}</span>
      </span>
      <form action={linkLecture}>
        {hidden("id", manual.id)}
        {hidden("uid", uid)}
        <PendingButton pendingLabel="Linking…" className={SMALL}>
          Same lecture
        </PendingButton>
      </form>
    </li>
  );
}
