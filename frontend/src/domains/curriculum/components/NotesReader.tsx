import {
  Calculator,
  ChevronLeft,
  ChevronRight,
  CircleHelp,
  Info,
  Lightbulb,
  ListChecks,
  ListTree,
  type LucideIcon,
  Star,
  TriangleAlert,
} from "lucide-react";

import { Inline, RichBlock } from "@/domains/journal/components/RichText";
import { PrintButton } from "@/domains/invoices/components/PrintButton";
import { ExhibitBlock } from "@/domains/mocks/components/ExhibitText";

import type { Curriculum } from "../services/Curriculum";
import {
  type CalloutTone,
  type NoteBlock,
  type NoteNode,
  NotesLayout,
} from "../services/NotesLayout";
import { ContinueReading, NotesContents, ReadingControls } from "./NotesClient";

const ACTION =
  "inline-flex h-9 cursor-pointer items-center gap-2 rounded-btn border border-line px-4 text-sm text-ink hover:border-muted";
const CALLOUTS: Record<
  CalloutTone,
  { label: string; icon: LucideIcon; boxed: boolean }
> = {
  note: { label: "Note", icon: Info, boxed: true },
  key: { label: "Key point", icon: Star, boxed: true },
  caveat: { label: "Caveat", icon: TriangleAlert, boxed: true },
  example: { label: "Example", icon: Calculator, boxed: false },
  question: { label: "Question", icon: CircleHelp, boxed: false },
  solution: { label: "Solution", icon: Lightbulb, boxed: false },
  book: { label: "Practice from the book", icon: ListChecks, boxed: false },
};

function Block({ block }: { block: NoteBlock }) {
  return block.kind === "p" ? (
    <RichBlock p={block.p} />
  ) : (
    <ExhibitBlock
      part={block.part}
      figureClassName="notes-figure mx-auto w-full max-w-lg"
    />
  );
}

function Node({ node }: { node: NoteNode }) {
  switch (node.kind) {
    case "class":
      return (
        <h2
          id={node.id}
          className="!mt-14 scroll-mt-24 border-t border-line pt-5 font-sans text-sm font-semibold text-muted first:!mt-0 first:border-0 first:pt-0"
        >
          <Inline text={node.text} />
        </h2>
      );
    case "h3":
      return (
        <h3
          id={node.id}
          className="!mt-10 scroll-mt-24 text-[1.15em] leading-snug font-semibold text-(--reading-heading)"
        >
          <Inline text={node.text} />
        </h3>
      );
    case "h4":
      return (
        <h4 className="!mt-7 font-semibold text-(--reading-heading)">
          <Inline text={node.text} />
        </h4>
      );
    case "divider":
      return (
        <p className="!mt-10 flex items-center gap-3 text-sm text-muted">
          <Inline text={node.text} />
          <span aria-hidden className="h-px flex-1 bg-line" />
        </p>
      );
    case "block":
      return <Block block={node.block} />;
    case "callout": {
      const { label, icon: Icon, boxed } = CALLOUTS[node.tone];
      if (node.tone === "book")
        return (
          <div className="notes-callout flex gap-3 rounded-md py-1 text-[0.9em] text-muted">
            <Icon
              aria-label={label}
              strokeWidth={1.75}
              className="mt-[0.3em] size-4 shrink-0"
            />
            <div className="min-w-0">
              {node.blocks.map((b, i) => (
                <Block key={i} block={b} />
              ))}
            </div>
          </div>
        );
      return (
        <aside
          className={`notes-callout space-y-3 border-l-[3px] border-(--reading-rule) ${boxed ? "rounded-r-lg bg-(--reading-callout) px-4 py-3" : "pl-4"}`}
        >
          <p className="flex items-center gap-1.5 text-[13px] font-semibold text-(--reading-heading)">
            <Icon aria-hidden strokeWidth={2} className="size-3.5" />
            {label}
          </p>
          {node.blocks.map((b, i) => (
            <Block key={i} block={b} />
          ))}
        </aside>
      );
    }
  }
}

/** One reading's notes on a paper sheet: Class dividers, callouts from the tutor's markers, contents beside it, the other readings below. */
export function NotesReader({
  curriculum,
  readingId,
  body: raw,
  noted,
}: {
  curriculum: Curriculum;
  readingId: string;
  body: string;
  noted: readonly string[];
}) {
  // The notes open with the module's name in bold ("**Equity Investments, Learning Module 1: …**"): the page title already says it.
  const body = raw.replace(
    /^\s*\*\*[^*\n]*Learning Module[^*\n]*\*\*\s*\n/,
    "",
  );
  const nodes = NotesLayout.build(body);
  const sections = NotesLayout.contents(nodes);
  const reading = curriculum.reading(readingId)!;
  const subject = curriculum.subjects.find((s) => s.code === reading.subject);
  const at = noted.indexOf(readingId);
  const [prev, next] = [noted[at - 1], noted[at + 1]].map((id) =>
    id ? { id, reading: curriculum.reading(id)! } : null,
  );
  const bySubject = curriculum.subjects
    .map((s) => ({
      s,
      ids: noted.filter((id) => curriculum.reading(id)?.subject === s.code),
    }))
    .filter((g) => g.ids.length > 0);

  return (
    <div className="mx-auto grid max-w-[70rem] gap-10 lg:grid-cols-[minmax(0,1fr)_15rem]">
      <article className="min-w-0 rounded-2xl border border-line bg-surface px-5 py-8 shadow-sm sm:px-12 sm:py-12 print:border-0 print:p-0 print:shadow-none">
        <div className="mx-auto max-w-[68ch] text-(length:--reading-size) leading-[1.7]">
          <p className="text-sm text-muted">
            {subject?.name} · Reading {reading.n} · {NotesLayout.minutes(body)}{" "}
            min read
          </p>
          <h1 className="mt-2 text-[1.75rem] leading-tight font-normal text-(--reading-heading) italic sm:text-4xl">
            {reading.title}
          </h1>
          <div className="mt-6 flex flex-wrap gap-2 print:hidden">
            <ContinueReading
              sections={sections}
              readingId={readingId}
              className={`${ACTION} border-ink font-semibold`}
            />
            <ReadingControls className={ACTION} />
            <a href="/student?tab=syllabus" className={ACTION}>
              <ListTree aria-hidden strokeWidth={1.75} className="size-4" />
              Open in syllabus
            </a>
            <PrintButton className={ACTION} />
          </div>
          <details className="mt-6 rounded-lg border border-line px-4 py-3 lg:hidden print:hidden">
            <summary className="cursor-pointer text-sm font-semibold">
              Contents
            </summary>
            <div className="mt-2">
              <NotesContents sections={sections} readingId={readingId} />
            </div>
          </details>

          <div className="mt-10 space-y-[0.9em]">
            {nodes.map((n, i) => (
              <Node key={i} node={n} />
            ))}
          </div>

          <nav
            aria-label="Previous and next reading"
            className="mt-16 grid gap-3 border-t border-line pt-6 grid-cols-[minmax(0,1fr)] sm:grid-cols-2 print:hidden"
          >
            {prev ? (
              <a
                href={`/student/notes?reading=${prev.id}`}
                className="group flex items-center gap-3 rounded-xl border border-line p-4 hover:border-muted"
              >
                <ChevronLeft
                  aria-hidden
                  strokeWidth={1.75}
                  className="size-5 shrink-0 text-muted transition-transform group-hover:-translate-x-0.5"
                />
                <span className="min-w-0">
                  <span className="block text-xs text-muted">
                    Previous · Reading {prev.reading.n}
                  </span>
                  <span className="block truncate text-sm font-semibold">
                    {prev.reading.title}
                  </span>
                </span>
              </a>
            ) : (
              <span />
            )}
            {next && (
              <a
                href={`/student/notes?reading=${next.id}`}
                className="group flex items-center justify-end gap-3 rounded-xl border border-line p-4 text-right hover:border-muted"
              >
                <span className="min-w-0">
                  <span className="block text-xs text-muted">
                    Next · Reading {next.reading.n}
                  </span>
                  <span className="block truncate text-sm font-semibold">
                    {next.reading.title}
                  </span>
                </span>
                <ChevronRight
                  aria-hidden
                  strokeWidth={1.75}
                  className="size-5 shrink-0 text-muted transition-transform group-hover:translate-x-0.5"
                />
              </a>
            )}
          </nav>

          <section
            aria-labelledby="all-readings"
            className="mt-12 print:hidden"
          >
            <h2
              id="all-readings"
              className="font-sans text-sm font-semibold text-muted"
            >
              All readings with notes
            </h2>
            {bySubject.map(({ s, ids }) => (
              <div key={s.code} className="mt-4">
                <p className="text-xs text-muted">{s.name}</p>
                <ul className="mt-1 grid gap-0.5 text-sm">
                  {ids.map((id) => {
                    const r = curriculum.reading(id)!;
                    const current = id === readingId;
                    return (
                      <li key={id}>
                        <a
                          href={`/student/notes?reading=${id}`}
                          aria-current={current ? "page" : undefined}
                          className={`flex gap-3 rounded-md px-2 py-1.5 hover:bg-ink/5 ${current ? "bg-ink/5 font-semibold" : ""}`}
                        >
                          <span className="w-5 shrink-0 text-muted tabular-nums">
                            {r.n}
                          </span>
                          <span className="min-w-0">{r.title}</span>
                        </a>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
          </section>
        </div>
      </article>

      <aside className="hidden lg:block print:hidden">
        <nav
          aria-label="Contents"
          className="sticky top-24 max-h-[calc(100svh-7rem)] overflow-y-auto pb-6"
        >
          <p className="pl-3 text-sm font-semibold text-(--reading-heading)">
            Contents
          </p>
          <NotesContents sections={sections} readingId={readingId} />
        </nav>
      </aside>
    </div>
  );
}
