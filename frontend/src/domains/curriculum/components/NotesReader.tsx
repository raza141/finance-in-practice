import {
  Calculator,
  ChevronLeft,
  ChevronRight,
  CircleHelp,
  Info,
  Lightbulb,
  ListChecks,
  ListTree,
  Printer,
  Sigma,
  type LucideIcon,
  Star,
  TriangleAlert,
} from "lucide-react";

import { Inline, RichBlock } from "@/domains/journal/components/RichText";
import { siteConfig } from "@/core/config/site";
import { PrintButton } from "@/domains/invoices/components/PrintButton";
import { ExhibitBlock } from "@/domains/mocks/components/ExhibitText";
import Link from "next/link";
import type { ReactNode } from "react";

import type { Curriculum } from "../services/Curriculum";
import {
  type CalloutTone,
  type NoteBlock,
  type NoteNode,
  NotesLayout,
} from "../services/NotesLayout";
import {
  ContinueReading,
  NotesContents,
  OpenAnswersForPrint,
  ReadingTools,
  RememberReading,
} from "./NotesClient";
import { EocPractice, type EocSetView } from "./EocPractice";

export type ReadingPart = "notes" | "practice";

/** A reading's page: /student/study/L2.2027.19, and ?part=practice for its end-of-chapter cases. */
export const studyHref = (readingId: string, part: ReadingPart = "notes") =>
  `/student/study/${readingId}${part === "notes" ? "" : `?part=${part}`}`;

/** A book's formula sheet: /student/study/formulas/EQ. */
export const formulasHref = (subject: string) => `/student/study/formulas/${subject}`;

// Printed pages carry the brand: running head and foot (Chrome and Edge draw @page margin boxes). Names go into CSS strings,
// so quotes and markup are dropped.
function printCss(head: string, reader: string): string {
  const cssText = (t: string) => `"${t.replace(/["\\<>\n]/g, "")}"`;
  const owner = siteConfig.contact.whatsapp.owner;
  return `@page{margin:20mm 16mm 18mm;@top-left{content:${cssText(siteConfig.name)};font:600 9pt sans-serif;color:#0b1120;border-bottom:.5pt solid #cbd5e1;vertical-align:bottom;padding-bottom:3mm}@top-right{content:${cssText(head)};font:9pt sans-serif;color:#475569;border-bottom:.5pt solid #cbd5e1;vertical-align:bottom;padding-bottom:3mm}@bottom-left{content:${cssText(`© ${new Date().getFullYear()} ${owner} · ${siteConfig.domain} · Prepared for ${reader}`)};font:8pt sans-serif;color:#475569;border-top:.5pt solid #cbd5e1;vertical-align:top;padding-top:3mm}@bottom-right{content:"Page " counter(page) " of " counter(pages);font:8pt sans-serif;color:#475569;border-top:.5pt solid #cbd5e1;vertical-align:top;padding-top:3mm}}`;
}

const ACTION =
  "inline-flex h-11 sm:h-9 cursor-pointer items-center gap-2 rounded-md px-2.5 text-sm text-muted hover:bg-ink/5 hover:text-ink";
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
          className="!mt-14 border-t border-line pt-5 font-sans text-sm font-semibold text-muted first:!mt-0 first:border-0 first:pt-0"
        >
          <Inline text={node.text} />
        </h2>
      );
    case "h3":
      return (
        <h3
          id={node.id}
          className="!mt-10 text-[1.15em] leading-snug font-semibold text-(--reading-heading)"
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
      // The student tries first: a Question shows its question and folds its working; a Solution folds whole. Print opens them.
      const folds =
        node.tone === "solution"
          ? node.blocks
          : node.tone === "question"
            ? node.blocks.slice(1)
            : [];
      const shown =
        node.tone === "solution"
          ? []
          : node.tone === "question"
            ? node.blocks.slice(0, 1)
            : node.blocks;
      const noun = node.tone === "solution" ? "solution" : "answer";
      return (
        <aside
          className={`notes-callout space-y-3 border-l-[3px] border-(--reading-rule) ${boxed ? "rounded-r-lg bg-(--reading-callout) px-4 py-3" : "pl-4"}`}
        >
          <p className="flex items-center gap-1.5 text-[13px] font-semibold text-(--reading-heading)">
            <Icon aria-hidden strokeWidth={2} className="size-3.5" />
            {label}
          </p>
          {shown.map((b, i) => (
            <Block key={i} block={b} />
          ))}
          {folds.length > 0 && (
            <details className="notes-answer group">
              <summary className="inline-flex cursor-pointer list-none items-center gap-1.5 rounded-md border border-line px-3 py-1.5 text-sm font-semibold text-ink hover:bg-ink/5 print:hidden [&::-webkit-details-marker]:hidden">
                <ChevronRight
                  aria-hidden
                  strokeWidth={2}
                  className="size-4 transition-transform group-open:rotate-90"
                />
                <span className="group-open:hidden">Show {noun}</span>
                <span className="hidden group-open:inline">Hide {noun}</span>
              </summary>
              <div className="mt-3 space-y-[0.9em]">
                {folds.map((b, i) => (
                  <Block key={i} block={b} />
                ))}
              </div>
            </details>
          )}
        </aside>
      );
    }
  }
}

/**
 * One reading on a paper sheet, in parts: its notes (Class dividers, callouts from the tutor's markers, contents beside it) and its
 * end-of-chapter practice. A part the reading hasn't got is left out. The other readings below.
 */
export function NotesReader({
  curriculum,
  readingId,
  body: raw,
  practice,
  part,
  noted,
  reader,
  los,
  progress = {},
  mixed = false,
  formulas = null,
}: {
  /** The book's formula sheet, when it has one: a toolbar link. */
  formulas?: string | null;
  /** The student has finished cases in two or more readings: the Practice list offers a mixed set. */
  mixed?: boolean;
  /** Per listed reading id: "Practice 2/5 · LOS 6/9", shown under All readings. */
  progress?: Record<string, string>;
  /** The learning-outcomes box (ReadingLos), above the notes. */
  los?: ReactNode;
  /** The student's name, printed on every page ("Prepared for …"). */
  reader: string;
  curriculum: Curriculum;
  readingId: string;
  /** null: no notes for this reading yet. */
  body: string | null;
  practice: EocSetView[];
  part: ReadingPart;
  /** Readings with notes or practice, in syllabus order. */
  noted: readonly string[];
}) {
  // The notes open with the module's name in bold ("**Equity Investments, Learning Module 1: …**"): the page title already says it.
  const body = (raw ?? "").replace(
    /^\s*\*\*[^*\n]*Learning Module[^*\n]*\*\*\s*\n/,
    "",
  );
  const parts = (
    [
      ["notes", "Notes", raw !== null],
      ["practice", "Practice", practice.length > 0],
    ] as const
  ).filter(([, , has]) => has);
  const notes = part === "notes" && raw !== null;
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

  // The owner and the student's name also go on the first page, for browsers without @page margin boxes.
  const owner = siteConfig.contact.whatsapp.owner;
  const css = printCss(`${subject?.name ?? ""} · Reading ${reading.n}`, reader);

  return (
    <div
      className={`notes-grid mx-auto grid justify-center gap-x-16 text-(length:--reading-size) grid-cols-[minmax(0,68ch)] lg:grid-cols-[minmax(0,68ch)_15rem]`}
    >
      <style dangerouslySetInnerHTML={{ __html: css }} />
      <OpenAnswersForPrint />
      <p aria-hidden className="notes-watermark hidden print:block">
        {siteConfig.name}
      </p>
      <header className="col-span-full min-w-0 print:mb-6">
        <p className="hidden border-b border-line pb-3 text-[9pt] text-muted print:block">
          Class notes by {owner} · {siteConfig.name} · {siteConfig.domain} ·
          Prepared for {reader}. For your own study; please don&apos;t share.
        </p>
        <p className="text-sm text-muted print:mt-4">
          {subject?.name} · Reading {reading.n} ·{" "}
          {notes
            ? `${NotesLayout.minutes(body)} min read`
            : `${practice.length} ${practice.length === 1 ? "case" : "cases"}`}
        </p>
        <h1 className="mt-2 text-[1.75rem] leading-tight font-normal text-(--reading-heading) italic [text-wrap:pretty] sm:text-[2.5rem]">
          {reading.title}
        </h1>
        {parts.length > 1 && (
          <nav
            aria-label="Parts of this reading"
            className="mt-5 flex gap-6 print:hidden"
          >
            {parts.map(([id, label]) => (
              <Link
                key={id}
                href={studyHref(readingId, id)}
                aria-current={part === id ? "page" : undefined}
                className={`inline-flex min-h-11 min-w-11 items-end justify-center border-b-2 pb-2 text-sm font-semibold sm:min-h-0 sm:min-w-0 sm:pb-1.5 ${part === id ? "border-gold text-ink" : "border-transparent text-muted hover:text-ink"}`}
              >
                {label}
              </Link>
            ))}
          </nav>
        )}
        <div className="mt-6 flex items-center justify-between gap-3 border-y border-line py-1.5 print:hidden">
          <div className="flex items-center gap-1">
            <Link href={`/student?tab=syllabus&reading=${readingId}`} className={ACTION}>
              <ListTree aria-hidden strokeWidth={1.75} className="size-4" />
              <span className="hidden sm:inline">Open in syllabus</span>
              <span className="sm:hidden">Syllabus</span>
            </Link>
            {notes && (
              <PrintButton className={ACTION}>
                <Printer aria-hidden strokeWidth={1.75} className="size-4" />
                <span className="hidden sm:inline">Print / Save as PDF</span>
                <span className="sm:hidden">Print</span>
              </PrintButton>
            )}
            {formulas && (
              <Link href={formulas} className={ACTION}>
                <Sigma aria-hidden strokeWidth={1.75} className="size-4" />
                <span className="hidden sm:inline">Formula sheet</span>
                <span className="sm:hidden">Formulas</span>
              </Link>
            )}
          </div>
          <ReadingTools contents={notes} />
        </div>
        {notes && (
          <ContinueReading
            sections={sections}
            readingId={readingId}
            className="mt-3 flex w-full items-center gap-2 rounded-md bg-ink/5 px-3 py-2 text-sm text-ink hover:bg-ink/10"
          />
        )}
      </header>

      <article className="min-w-0 leading-[1.7] break-words">
        {notes ? (
          <>
            {los}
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

            {practice.length > 0 && (
              <PartLink
                href={studyHref(readingId, "practice")}
                label="Practice this reading"
                detail={`${practice.length} ${practice.length === 1 ? "case" : "cases"} · ${practice.reduce((n, s) => n + s.count, 0)} questions`}
              />
            )}
          </>
        ) : (
          <EocPractice readingId={readingId} sets={practice} mixed={mixed} />
        )}

        <nav
          aria-label="Previous and next reading"
          className="mt-16 grid gap-3 border-t border-line pt-6 grid-cols-[minmax(0,1fr)] sm:grid-cols-2 print:hidden"
        >
          {prev ? (
            <Link
              href={studyHref(prev.id, part)}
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
            </Link>
          ) : (
            <span />
          )}
          {next && (
            <Link
              href={studyHref(next.id, part)}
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
            </Link>
          )}
        </nav>

        <RememberReading id={readingId} n={reading.n} title={reading.title} />
        <section aria-labelledby="all-readings" className="mt-12 print:hidden">
          <h2
            id="all-readings"
            className="font-sans text-sm font-semibold text-muted"
          >
            All readings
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
                      <Link
                        href={studyHref(id, part)}
                        aria-current={current ? "page" : undefined}
                        className={`flex min-h-11 items-center gap-3 rounded-md px-2 py-1.5 hover:bg-ink/5 sm:min-h-0 ${current ? "bg-ink/5 font-semibold" : ""}`}
                      >
                        <span className="w-5 shrink-0 text-muted tabular-nums">
                          {r.n}
                        </span>
                        <span className="min-w-0 flex-1">{r.title}</span>
                        {progress[id] && (
                          <span className="hidden shrink-0 text-xs font-normal text-muted tabular-nums sm:inline">{progress[id]}</span>
                        )}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </section>
      </article>

      {notes && (
        <aside className="notes-aside hidden pt-10 lg:block print:hidden">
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
      )}
    </div>
  );
}

/** The notes' last stop before the next reading (as a lesson ends in its practice). */
function PartLink({
  href,
  label,
  detail,
}: {
  href: string;
  label: ReactNode;
  detail: string;
}) {
  return (
    <Link
      href={href}
      className="group mt-14 flex items-center gap-4 rounded-xl border border-ink/30 p-5 hover:border-ink print:hidden"
    >
      <ListChecks aria-hidden strokeWidth={1.75} className="size-6 shrink-0" />
      <span className="min-w-0 flex-1">
        <span className="block font-semibold">{label}</span>
        <span className="block text-sm text-muted">{detail}</span>
      </span>
      <ChevronRight
        aria-hidden
        strokeWidth={1.75}
        className="size-5 shrink-0 text-muted transition-transform group-hover:translate-x-0.5"
      />
    </Link>
  );
}

/** A book's formula sheet: the tutor's formulas reading by reading, one page to print. */
export function FormulaSheet({ code, subject, body, reader, back }: { code: string; subject: string; body: string; reader: string; back: string | null }) {
  const nodes = NotesLayout.build(body);
  const sections = NotesLayout.contents(nodes);
  const owner = siteConfig.contact.whatsapp.owner;
  const key = `formulas-${code}`;
  return (
    <div className="notes-grid mx-auto grid justify-center gap-x-16 text-(length:--reading-size) grid-cols-[minmax(0,68ch)] lg:grid-cols-[minmax(0,68ch)_15rem]">
      <style dangerouslySetInnerHTML={{ __html: printCss(`${subject} · Formula sheet`, reader) }} />
      <p aria-hidden className="notes-watermark hidden print:block">
        {siteConfig.name}
      </p>
      <header className="col-span-full min-w-0 print:mb-6">
        <p className="hidden border-b border-line pb-3 text-[9pt] text-muted print:block">
          Formula sheet by {owner} · {siteConfig.name} · {siteConfig.domain} · Prepared for {reader}. For your own study; please don&apos;t share.
        </p>
        <p className="text-sm text-muted print:mt-4">{subject}</p>
        <h1 className="mt-2 text-[1.75rem] leading-tight font-normal text-(--reading-heading) italic sm:text-[2.5rem]">Formula sheet</h1>
        <div className="mt-6 flex items-center justify-between gap-3 border-y border-line py-1.5 print:hidden">
          <div className="flex items-center gap-1">
            {back && (
              <Link href={back} className={ACTION}>
                <ChevronLeft aria-hidden strokeWidth={1.75} className="size-4" />
                Back to reading
              </Link>
            )}
            <PrintButton className={ACTION}>
              <Printer aria-hidden strokeWidth={1.75} className="size-4" />
              <span className="hidden sm:inline">Print / Save as PDF</span>
              <span className="sm:hidden">Print</span>
            </PrintButton>
          </div>
          <ReadingTools />
        </div>
      </header>
      <article className="min-w-0 leading-[1.7] break-words">
        <details className="mt-6 rounded-lg border border-line px-4 py-3 lg:hidden print:hidden">
          <summary className="cursor-pointer text-sm font-semibold">Contents</summary>
          <div className="mt-2">
            <NotesContents sections={sections} readingId={key} />
          </div>
        </details>
        <div className="mt-10 space-y-[0.9em]">
          {nodes.map((n, i) => (
            <Node key={i} node={n} />
          ))}
        </div>
      </article>
      <aside className="notes-aside hidden pt-10 lg:block print:hidden">
        <nav aria-label="Contents" className="sticky top-24 max-h-[calc(100svh-7rem)] overflow-y-auto pb-6">
          <p className="pl-3 text-sm font-semibold text-(--reading-heading)">Contents</p>
          <NotesContents sections={sections} readingId={key} />
        </nav>
      </aside>
    </div>
  );
}
