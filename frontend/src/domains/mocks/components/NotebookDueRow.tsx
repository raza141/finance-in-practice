import { ChevronRight, RotateCcw } from "lucide-react";
import Link from "next/link";

import { StudyContent } from "@/domains/curriculum/server/StudyContent";

import { MockNotebook } from "../services/MockNotebook";

/** Home's study row for the mistakes notebook, only when questions are due today. */
export async function NotebookDueRow({ clientId }: { clientId: string }) {
  const due = MockNotebook.dueCount(await StudyContent.notebook(clientId));
  if (due === 0) return null;
  return (
    <li>
      <Link
        href="/student/mocks/notebook"
        className="group flex min-h-14 w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition-colors duration-150 hover:bg-ink/5 focus-visible:outline-2 focus-visible:outline-quant"
      >
        <span aria-hidden className="grid size-9 shrink-0 place-items-center rounded-lg bg-surface-raised text-quant">
          <RotateCcw strokeWidth={1.75} className="size-[18px]" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-medium text-ink">Mistakes notebook</span>
          <span className="block truncate text-xs text-muted">{due === 1 ? "1 question due today" : `${due} questions due today`}</span>
        </span>
        <ChevronRight aria-hidden className="size-4 shrink-0 text-muted transition-transform duration-150 group-hover:translate-x-0.5" />
      </Link>
    </li>
  );
}
