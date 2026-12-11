import { ChevronRight } from "lucide-react";

import { PendingButton } from "@/domains/admin/components/PendingButton";

import { openEocSet, openMixedSet } from "../actions/eoc";

export type EocSetView = {
  name: string;
  count: number;
  last: { score: number; total: number } | null;
  open: boolean;
};

const ROW =
  "group flex w-full cursor-pointer items-center gap-4 rounded-xl border border-line px-4 py-4 text-left hover:border-muted";

function row(i: number, s: EocSetView, detail: string) {
  return (
    <>
      <span className="w-6 shrink-0 text-muted tabular-nums">{i + 1}</span>
      <span className="min-w-0 flex-1">
        <span className="block font-semibold">{s.name}</span>
        <span className="block text-sm text-muted">{detail}</span>
      </span>
      {s.open && <span className="text-sm text-muted">In progress</span>}
      {s.last && !s.open && (
        <span className="text-sm tabular-nums">
          {s.last.score}/{s.last.total}
        </span>
      )}
      <ChevronRight
        aria-hidden
        strokeWidth={1.75}
        className="size-5 shrink-0 text-muted transition-transform group-hover:translate-x-0.5"
      />
    </>
  );
}

/** A reading's end-of-chapter cases, each with the student's last score; a case opens in the mock player (openEocSet). */
export function EocPractice({
  readingId,
  sets,
  mixed = false,
}: {
  readingId: string;
  sets: EocSetView[];
  mixed?: boolean;
}) {
  return (
    <>
    <ul className="mt-8 grid gap-2">
      {sets.map((s, i) => (
        <li key={s.name}>
          <form action={openEocSet}>
            <input type="hidden" name="reading" value={readingId} />
            <input type="hidden" name="name" value={s.name} />
            <PendingButton pendingLabel={row(i, s, "Opening…")} className={ROW}>
              {row(i, s, `${s.count} questions`)}
            </PendingButton>
          </form>
        </li>
      ))}
    </ul>
    {mixed && (
      <form action={openMixedSet} className="mt-4">
        <input type="hidden" name="reading" value={readingId} />
        <PendingButton pendingLabel="Opening…" className="h-11 rounded-btn border border-line px-5 text-sm font-semibold hover:border-quant/60">
          Mixed set from readings you&apos;ve practised
        </PendingButton>
      </form>
    )}
    </>
  );
}
