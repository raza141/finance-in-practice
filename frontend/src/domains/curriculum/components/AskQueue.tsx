import { MessageCircleQuestion } from "lucide-react";
import Link from "next/link";

import type { Curriculum } from "../services/Curriculum";
import type { AskItem } from "../types";
import { ClearAskButton } from "./ClearAskButton";

/** The Tutor Board's "Ask in session" list: each student's asked LOS, oldest first, for the next 1-on-1. Owner only. */
export function AskQueue({
  items,
  curricula,
}: {
  items: readonly AskItem[];
  curricula: readonly Curriculum[];
}) {
  const students = Map.groupBy(items, (i) => i.clientId);
  return (
    <section aria-labelledby="ask-heading" className="mt-10">
      <h2
        id="ask-heading"
        className="flex items-center gap-2 text-lg font-semibold"
      >
        <MessageCircleQuestion
          aria-hidden
          strokeWidth={1.75}
          className="size-5"
        />
        Ask in session
        <span
          className={`tabular-nums ${items.length ? "text-gold" : "text-muted"}`}
        >
          {items.length}
        </span>
      </h2>
      {items.length === 0 ? (
        <p className="mt-3 text-sm text-muted">Nothing asked yet.</p>
      ) : (
        <ul className="mt-4 divide-y divide-line border-y border-line">
          {[...students.values()].map((asks) => (
            <li key={asks[0].clientId} className="py-4">
              <Link
                href={`/admin/clients/${asks[0].clientId}`}
                className="font-semibold text-ink hover:text-quant"
              >
                {asks[0].name}
              </Link>
              <ul className="mt-2 grid gap-3">
                {asks.map((a) => {
                  const found = curricula
                    .map((c) => c.los(a.losId))
                    .find(Boolean);
                  return (
                    <li
                      key={a.losId}
                      className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2 text-sm"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="text-muted">
                          {found
                            ? `${a.losId.slice(0, 2)} · Reading ${found.reading.n} · ${found.reading.title} · LOS ${found.los.id}`
                            : a.losId}
                        </p>
                        {found && <p className="text-ink">{found.los.text}</p>}
                        {a.note && (
                          <p className="mt-1 text-ink italic">{`“${a.note}”`}</p>
                        )}
                      </div>
                      <ClearAskButton clientId={a.clientId} losId={a.losId} />
                    </li>
                  );
                })}
              </ul>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
