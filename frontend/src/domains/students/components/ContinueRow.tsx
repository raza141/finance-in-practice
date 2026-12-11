"use client";

import { BookOpen, ChevronRight } from "lucide-react";
import Link from "next/link";
import { useSyncExternalStore } from "react";

import { LAST_KEY } from "@/domains/curriculum/components/readingLook";

/** Home's first study row: back to the reading last opened on this device. Nothing until one has been opened. */
export function ContinueRow() {
  const raw = useSyncExternalStore(
    () => () => {},
    () => localStorage.getItem(LAST_KEY),
    () => null,
  );
  let last: { id: string; n: number; title: string } | null = null;
  try {
    last = raw ? JSON.parse(raw) : null;
  } catch {}
  if (!last?.id) return null;
  return (
    <li>
      <Link
        href={`/student/study/${last.id}`}
        className="group flex min-h-14 w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition-colors duration-150 hover:bg-ink/5 focus-visible:outline-2 focus-visible:outline-quant"
      >
        <span aria-hidden className="grid size-9 shrink-0 place-items-center rounded-lg bg-surface-raised text-quant">
          <BookOpen strokeWidth={1.75} className="size-[18px]" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-medium text-ink">Continue reading</span>
          <span className="block truncate text-xs text-muted">
            Reading {last.n} · {last.title}
          </span>
        </span>
        <ChevronRight aria-hidden className="size-4 shrink-0 text-muted transition-transform duration-150 group-hover:translate-x-0.5" />
      </Link>
    </li>
  );
}
