"use client";

import { useActionState, useState } from "react";

import { FIELD } from "@/domains/admin/components/FormField";
import { PRIMARY_ACTION } from "@/domains/admin/components/PageHeader";

import { saveReadingNote } from "../actions/losProgress";
import { LosProgressContract } from "../services/LosProgressContract";

/** One reading's notes. The box is controlled, so a refused save keeps every word typed. */
export function ReadingNoteForm({
  readingId,
  title,
  body,
}: {
  readingId: string;
  title: string;
  body: string;
}) {
  const [text, setText] = useState(body);
  const [state, action, saving] = useActionState(saveReadingNote, {
    ok: false,
  });
  return (
    <form action={action} className="mt-6 grid gap-3">
      <input type="hidden" name="readingId" value={readingId} />
      <label>
        <span className="text-xs text-muted">{`Notes on ${title}`}</span>
        <textarea
          name="body"
          rows={24}
          maxLength={LosProgressContract.MAX_NOTES}
          value={text}
          onChange={(e) => setText(e.target.value)}
          className={`${FIELD} font-mono text-sm`}
        />
      </label>
      {state.message ? (
        <p role="alert" className="text-sm text-gold">
          {state.message}
        </p>
      ) : (
        state.ok && <p className="text-sm text-muted">Saved.</p>
      )}
      <div>
        <button
          type="submit"
          disabled={saving}
          aria-busy={saving}
          className={`${PRIMARY_ACTION} disabled:cursor-wait disabled:opacity-60`}
        >
          {saving ? "Saving…" : "Save"}
        </button>
      </div>
    </form>
  );
}
