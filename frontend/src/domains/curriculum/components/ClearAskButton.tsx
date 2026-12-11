"use client";

import { useState, useTransition } from "react";

import { SECONDARY_ACTION } from "@/domains/admin/components/PageHeader";

import { clearQuestionAsk } from "@/domains/mocks/actions/asks";

import { clearLosAsk } from "../actions/losProgress";

/** The tutor covered it in session: an LOS ask (the student's Weak / Building / Strong stays) or a question ask. */
export function ClearAskButton({
  clientId,
  losId,
  questionId,
}: {
  clientId: string;
  losId?: string;
  questionId?: string;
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
            setFailed(!(questionId ? await clearQuestionAsk(clientId, questionId) : await clearLosAsk(clientId, losId ?? "")).ok);
          })
        }
        className={SECONDARY_ACTION}
      >
        Clear
      </button>
    </span>
  );
}
