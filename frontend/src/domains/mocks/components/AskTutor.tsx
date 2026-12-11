"use client";

import { MessageCircleQuestion } from "lucide-react";
import { useState, useTransition } from "react";

import { askTutor } from "../actions/asks";

/** "Ask your tutor" under a question: an optional note, then Send; the tutor sees it on the Tutor Board for the next session. */
export function AskTutor({ questionId, asked: initial = false }: { questionId: string; asked?: boolean }) {
  const [asked, setAsked] = useState(initial);
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, start] = useTransition();

  if (asked)
    return (
      <p className="inline-flex min-h-11 items-center gap-2 text-sm text-muted sm:min-h-0">
        <MessageCircleQuestion aria-hidden strokeWidth={1.75} className="size-4" />
        Asked your tutor
      </p>
    );
  if (!open)
    return (
      <button type="button" onClick={() => setOpen(true)} className="inline-flex min-h-11 w-fit items-center gap-2 text-sm font-semibold text-ink hover:text-quant sm:min-h-0">
        <MessageCircleQuestion aria-hidden strokeWidth={1.75} className="size-4 text-muted" />
        Ask your tutor
      </button>
    );
  return (
    <form
      className="flex flex-wrap items-center gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const result = await askTutor(questionId, note);
          if (result.ok) setAsked(true);
          else setError(result.message ?? "Couldn't send. Try again.");
        });
      }}
    >
      <input
        type="text"
        aria-label="Note for your tutor"
        placeholder="Note for your tutor"
        maxLength={300}
        value={note}
        onChange={(e) => setNote(e.target.value)}
        className="h-10 w-full max-w-md rounded-lg border border-line bg-surface px-3 text-base text-ink placeholder:text-muted sm:text-sm"
      />
      <button type="submit" disabled={busy} className="h-10 rounded-btn border border-line px-4 text-sm font-semibold hover:border-quant/60 disabled:opacity-60">
        {busy ? "Sending…" : "Send"}
      </button>
      {error && (
        <span role="alert" className="text-sm text-red-300">
          {error}
        </span>
      )}
    </form>
  );
}
