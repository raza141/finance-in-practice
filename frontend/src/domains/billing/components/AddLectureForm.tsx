"use client";

import { useEffect, useId, useRef, useState } from "react";

import { CatalogueContract } from "@/domains/catalogue/services/CatalogueContract";
import type { ServicePrice } from "@/domains/catalogue/types";
import { RAISED_GOLD } from "@/core/components/ui/buttonStyles";
import { PRIMARY_ACTION } from "@/domains/admin/components/PageHeader";
import { FIELD } from "@/domains/admin/components/FormField";
import { PendingButton } from "@/domains/admin/components/PendingButton";
import { InvoiceMath } from "@/domains/invoices/services/InvoiceMath";

import { addLecture } from "../actions/lectures";

export interface ServiceOption {
  id: string;
  code: string;
  name: string;
  prices: ServicePrice[];
}

const LABEL = "text-xs text-muted";

/**
 * Add a past lecture, the way an invoice line starts: pick the service code (its name and price come with it), then the day, time and hours,
 * then one-on-one or group; a group asks for its own price per hour.
 */
export function AddLectureForm({
  clients,
  services,
  today,
  groupRate,
  open,
  message,
}: {
  clients: { id: string; name: string; /** Their own hourly rate in minor units, if they have one. */ rateMinor: number | null }[];
  services: ServiceOption[];
  today: string;
  /** The usual price per student per hour of a group lecture, as typed (e.g. "100"). */
  groupRate: string;
  open: boolean;
  message?: string;
}) {
  const [serviceId, setServiceId] = useState("");
  const [kind, setKind] = useState<"one_on_one" | "group">("one_on_one");
  const [date, setDate] = useState(today);
  const [hoursText, setHoursText] = useState("1");
  const service = services.find((s) => s.id === serviceId);
  const price = service ? CatalogueContract.priceOn(service.prices, "hour", "AED", date) : null;
  const group = kind === "group";
  // The catalogue's hourly price fills the rate for a one-on-one; typing in the box overrides it. A group has no catalogue price: it asks for its own.
  const [typed, setTyped] = useState<string | null>(null);
  const [booked, setBooked] = useState("");
  const own = clients.find((c) => c.id === booked)?.rateMinor ?? null;
  // One-on-one: the student's own hourly rate, else the service's catalogue price. Group: the usual price per student. Typing overrides any of them.
  const rate = typed ?? (group ? groupRate : own !== null ? InvoiceMath.majorInput(own) : price ? InvoiceMath.majorInput(price.rateMinor) : "");
  const [others, setOthers] = useState<string[]>([]);
  const [guests, setGuests] = useState("0");
  const picked = others.filter(Boolean);
  const heads = 1 + picked.length + (Number.isInteger(Number(guests)) ? Math.max(0, Number(guests)) : 0);
  const hours = Number(hoursText.replace(",", "."));
  const total = Number(rate.replace(",", ".")) * heads * (Number.isFinite(hours) ? hours : 0);
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useId();
  // A refused save sends the page back with the form wanted open: show it again, with the message on the page behind.
  useEffect(() => {
    if (open && !dialog.current?.open) dialog.current?.showModal();
  }, [open]);

  return (
    <>
      <button type="button" onClick={() => dialog.current?.showModal()} className={PRIMARY_ACTION}>
        Add a past lecture
      </button>
      <dialog
        ref={dialog}
        aria-labelledby={heading}
        onClick={(e) => e.target === dialog.current && dialog.current?.close()}
        className="m-auto max-h-[92dvh] w-[min(44rem,calc(100vw-1.5rem))] overflow-y-auto rounded-2xl border border-line bg-canvas p-0 text-ink backdrop:bg-black/60"
      >
        <form action={addLecture} className="grid gap-4 p-5 sm:grid-cols-2 sm:p-6">
          <h3 id={heading} className="text-xl font-normal italic sm:col-span-2">
            Add a past lecture
          </h3>
          {message && (
            <p role="alert" className="text-sm text-gold sm:col-span-2">
              {message}
            </p>
          )}
          <fieldset className="sm:col-span-2">
            <legend className={LABEL}>Kind</legend>
            <input type="hidden" name="kind" value={kind} />
            <div className="mt-1 inline-flex rounded-md border border-line p-0.5" role="radiogroup" aria-label="Kind">
              {(
                [
                  ["one_on_one", "One-on-one"],
                  ["group", "Group"],
                ] as const
              ).map(([value, text]) => (
                <button
                  key={value}
                  type="button"
                  role="radio"
                  aria-checked={kind === value}
                  onClick={() => {
                    setKind(value);
                    setTyped(null);
                  }}
                  className={`min-h-11 rounded px-5 text-sm transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-gold ${kind === value ? "bg-surface-raised text-ink" : "text-muted hover:text-ink"}`}
                >
                  {text}
                </button>
              ))}
            </div>
          </fieldset>

          <label className={`${LABEL} sm:col-span-2`}>
            {group ? "Student who booked" : "Student"}
            <select
              name="clientId"
              value={booked}
              onChange={(e) => {
                setBooked(e.target.value);
                setTyped(null);
              }}
              className={FIELD}
            >
              <option value="">Not on the list: add below</option>
              {clients.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
          {!booked && (
            <details className="sm:col-span-2">
              <summary className="cursor-pointer text-sm text-muted">New student</summary>
              <div className="mt-3 grid gap-4 sm:grid-cols-3">
                <label className={LABEL}>
                  Name
                  <input name="newName" maxLength={120} className={FIELD} />
                </label>
                <label className={LABEL}>
                  Email
                  <input name="newEmail" type="email" maxLength={160} className={FIELD} />
                </label>
                <label className={LABEL}>
                  Phone
                  <input name="newPhone" type="tel" maxLength={40} className={FIELD} />
                </label>
              </div>
            </details>
          )}
          {group && (
            <div className="grid gap-3 sm:col-span-2">
              <input type="hidden" name="others" value={picked.join(",")} />
              {others.map((id, i) => (
                <div key={i} className="flex items-end gap-2">
                  <label className={`${LABEL} flex-1`}>
                    Another student from my list
                    <select value={id} onChange={(e) => setOthers((list) => list.map((v, j) => (j === i ? e.target.value : v)))} className={FIELD}>
                      <option value="">Pick a student</option>
                      {clients
                        .filter((c) => c.id !== booked && (c.id === id || !others.includes(c.id)))
                        .map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name}
                          </option>
                        ))}
                    </select>
                  </label>
                  <button
                    type="button"
                    onClick={() => setOthers((list) => list.filter((_, j) => j !== i))}
                    aria-label={`Remove student ${i + 2}`}
                    className="min-h-11 px-2 text-sm text-muted hover:text-ink"
                  >
                    Remove
                  </button>
                </div>
              ))}
              <div className="flex flex-wrap items-end gap-4">
                <button
                  type="button"
                  onClick={() => setOthers((list) => [...list, ""])}
                  className="min-h-11 rounded-md border border-line px-3.5 text-sm text-muted hover:border-quant/50 hover:text-ink"
                >
                  Add a student from my list
                </button>
                <label className={LABEL}>
                  Other students, not in my list
                  <input name="guests" inputMode="numeric" value={guests} onChange={(e) => setGuests(e.target.value)} className={`${FIELD} w-28`} />
                </label>
              </div>
            </div>
          )}

          <label className={`${LABEL} sm:col-span-2`}>
            Service code
            <select
              name="serviceId"
              value={serviceId}
              onChange={(e) => {
                setServiceId(e.target.value);
                setTyped(null);
              }}
              className={FIELD}
            >
              <option value="">No service</option>
              {services.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.code} · {s.name}
                </option>
              ))}
            </select>
          </label>
          <label className={LABEL}>
            Date
            <input name="date" type="date" max={today} value={date} onChange={(e) => setDate(e.target.value)} required className={FIELD} />
          </label>
          <label className={LABEL}>
            Start time
            <input name="time" type="time" defaultValue="17:00" required className={FIELD} />
          </label>
          <label className={LABEL}>
            Hours
            <input name="hours" inputMode="decimal" value={hoursText} onChange={(e) => setHoursText(e.target.value)} required className={FIELD} />
          </label>
          <label className={LABEL}>
            {group ? "Rate per student per hour" : "Rate per hour"}
            <input name="rate" inputMode="decimal" required={group} value={rate} onChange={(e) => setTyped(e.target.value)} className={FIELD} />
          </label>
          {group && heads > 1 && total > 0 && (
            <p className="text-sm text-ink sm:col-span-2">
              {heads} students × {rate} × {hoursText} h = {InvoiceMath.money(Math.round(total * 100), "AED")}
            </p>
          )}
          <label className={`${LABEL} sm:col-span-2`}>
            Note
            <input name="note" maxLength={200} className={FIELD} />
          </label>
          {message && (
            <label className="flex min-h-11 items-center gap-2 text-sm text-muted sm:col-span-2">
              <input type="checkbox" name="anyway" /> Save anyway if it overlaps another lecture
            </label>
          )}
          <div className="sticky bottom-0 -mx-5 -mb-5 flex items-center justify-between gap-3 border-t border-line bg-canvas px-5 py-3 sm:col-span-2 sm:-mx-6 sm:-mb-6 sm:px-6">
            <button type="button" onClick={() => dialog.current?.close()} className="min-h-11 px-2 text-sm text-muted hover:text-ink">
              Cancel
            </button>
            <PendingButton pendingLabel="Saving…" className={`${RAISED_GOLD} h-11 rounded-md px-5 text-sm font-medium`}>
              Add lecture
            </PendingButton>
          </div>
        </form>
      </dialog>
    </>
  );
}
