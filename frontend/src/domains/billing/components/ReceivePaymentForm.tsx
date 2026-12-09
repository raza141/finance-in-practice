"use client";

import { useEffect, useId, useRef, useState } from "react";

import { RAISED_GOLD } from "@/core/components/ui/buttonStyles";
import { FIELD } from "@/domains/admin/components/FormField";
import { PRIMARY_ACTION } from "@/domains/admin/components/PageHeader";
import { PendingButton } from "@/domains/admin/components/PendingButton";
import { InvoiceMath } from "@/domains/invoices/services/InvoiceMath";

import { receivePayment } from "../actions/payments";

const LABEL = "text-xs text-muted";

/** Money received from a student: how much, how, when. It shows where the money goes before it is posted. */
export function ReceivePaymentForm({
  clientId,
  owedMinor,
  creditMinor,
  today,
  open,
  submissionKey,
}: {
  submissionKey: string;
  clientId: string;
  owedMinor: number;
  creditMinor: number;
  today: string;
  open: boolean;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useId();
  const [amount, setAmount] = useState("");
  const [method, setMethod] = useState<"bank" | "cash">("bank");
  useEffect(() => {
    if (open && !dialog.current?.open) dialog.current?.showModal();
  }, [open]);

  const minor = InvoiceMath.parseMajor(amount) ?? 0;
  const clears = Math.min(minor, Math.max(owedMinor, 0));
  const kept = minor - clears;
  const money = (n: number) => InvoiceMath.money(n, "AED");

  return (
    <>
      <button type="button" onClick={() => dialog.current?.showModal()} className={PRIMARY_ACTION}>
        Receive payment
      </button>
      <dialog
        ref={dialog}
        aria-labelledby={heading}
        onClick={(e) => e.target === dialog.current && dialog.current?.close()}
        className="m-auto max-h-[92dvh] w-[min(30rem,calc(100vw-1.5rem))] overflow-y-auto rounded-2xl border border-line bg-canvas p-0 text-ink backdrop:bg-black/60"
      >
        <form action={receivePayment} className="grid gap-4 p-5 sm:p-6">
          <h3 id={heading} className="text-xl font-normal italic">
            Receive payment
          </h3>
          <input type="hidden" name="clientId" value={clientId} />
          <input type="hidden" name="submissionKey" value={submissionKey} />
          <input type="hidden" name="method" value={method} />
          <p className="text-sm text-muted">
            Owes {money(Math.max(owedMinor, 0))}
            {creditMinor > 0 && ` · Credit ${money(creditMinor)}`}
          </p>
          <label className={LABEL}>
            Amount (AED)
            <input
              name="amount"
              required
              inputMode="decimal"
              autoComplete="off"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              className={`${FIELD} mt-1`}
            />
          </label>
          <fieldset>
            <legend className={LABEL}>Received by</legend>
            <div className="mt-1 inline-flex rounded-md border border-line p-0.5" role="radiogroup" aria-label="Received by">
              {(
                [
                  ["bank", "Bank transfer"],
                  ["cash", "Cash"],
                ] as const
              ).map(([value, text]) => (
                <button
                  key={value}
                  type="button"
                  role="radio"
                  aria-checked={method === value}
                  onClick={() => setMethod(value)}
                  className={`min-h-11 rounded px-5 text-sm transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-gold ${method === value ? "bg-surface-raised text-ink" : "text-muted hover:text-ink"}`}
                >
                  {text}
                </button>
              ))}
            </div>
          </fieldset>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className={LABEL}>
              Date
              <input name="paidOn" type="date" required max={today} defaultValue={today} className={`${FIELD} mt-1`} />
            </label>
            <label className={LABEL}>
              Reference
              <input name="reference" maxLength={80} autoComplete="off" className={`${FIELD} mt-1`} />
            </label>
          </div>
          {minor > 0 && (
            <p className="rounded-md border border-line bg-surface p-3 text-sm tabular-nums" aria-live="polite">
              Clears {money(clears)}
              {kept > 0 && ` · ${money(kept)} kept as credit`}
              {" · "}Owes {money(Math.max(owedMinor - clears, 0))}
            </p>
          )}
          <div className="flex items-center justify-between gap-3 border-t border-line pt-4">
            <button type="button" onClick={() => dialog.current?.close()} className="min-h-11 px-2 text-sm text-muted hover:text-ink">
              Cancel
            </button>
            <PendingButton pendingLabel="Posting…" className={`${RAISED_GOLD} h-11 rounded-md px-5 text-sm font-medium`}>
              Post payment and receipt
            </PendingButton>
          </div>
        </form>
      </dialog>
    </>
  );
}
