"use client";

import { useState, useTransition } from "react";

import { SECONDARY_ACTION } from "@/domains/admin/components/PageHeader";

import { clearLosAsk } from "../actions/losProgress";

/** The tutor covered it in session. The student's Weak / Building / Strong stays. */
export function ClearAskButton({
  clientId,
  losId,
}: {
  clientId: string;
  losId: string;
}) {
  const [busy, start] = useTransition();
  const [failed, setFailed] = useState(false);
  return (
    <span className="flex items-center gap-2">
      {failed && (
        <span role="alert" className="text-xs text-red-300">
          Not cleared
        </span>
      )}
      <button
        type="button"
        disabled={busy}
        onClick={() =>
          start(async () => {
            setFailed(!(await clearLosAsk(clientId, losId)).ok);
          })
        }
        className={SECONDARY_ACTION}
      >
        Clear
      </button>
    </span>
  );
}
