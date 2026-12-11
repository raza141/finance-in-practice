"use client";

import { useState } from "react";

import { saveLosMark } from "../actions/losProgress";
import type { Los } from "../types";
import { EMPTY, LosRow, type Mark } from "./SyllabusPanel";

/** The reading's learning outcomes above its notes, marked in place: the same marks as Plan → Syllabus. */
export function ReadingLos({ los, marks: initial, canMark }: { los: { id: string; los: Los }[]; marks: Record<string, Mark>; canMark: boolean }) {
  const [marks, setMarks] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const marked = los.filter((l) => marks[l.id]?.confidence).length;

  async function save(losId: string, next: Mark) {
    const before = marks[losId] ?? EMPTY;
    setMarks((m) => ({ ...m, [losId]: next }));
    setError(null);
    const result = await saveLosMark({ losId, ...next });
    if (!result.ok) {
      setMarks((m) => ({ ...m, [losId]: before }));
      setError(result.message ?? "Couldn't save. Refresh and try again.");
    }
  }

  return (
    <details className="mt-6 rounded-lg border border-line px-4 py-3 print:hidden">
      <summary className="flex min-h-11 cursor-pointer items-center justify-between gap-3 text-sm font-semibold sm:min-h-0">
        Learning outcomes
        <span className="font-normal text-muted tabular-nums">
          {marked} of {los.length} marked
        </span>
      </summary>
      {error && (
        <p role="alert" className="mt-3 text-sm text-red-300">
          {error}
        </p>
      )}
      <ul className="mt-4 grid gap-4">
        {los.map((l) => (
          <LosRow key={l.id} los={l.los} mark={marks[l.id] ?? EMPTY} canMark={canMark} onSave={(next) => void save(l.id, next)} />
        ))}
      </ul>
    </details>
  );
}
