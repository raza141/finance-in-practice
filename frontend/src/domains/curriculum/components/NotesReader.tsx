import { ChevronLeft, ChevronRight, ListTree } from "lucide-react";

import { InlineText } from "@/domains/journal/services/InlineText";
import { Inline } from "@/domains/journal/components/RichText";
import { PrintButton } from "@/domains/invoices/components/PrintButton";
import { ExhibitText } from "@/domains/mocks/components/ExhibitText";
import { MockExhibits } from "@/domains/mocks/services/MockExhibits";

import type { Curriculum } from "../services/Curriculum";

const LINK = "rounded-md px-2 py-1.5 text-sm text-ink/90 hover:bg-ink/5 hover:text-ink";

/** The bold one-line headings of a reading's notes, in order, once each: the reader's contents. */
function sectionsOf(body: string): { text: string; id: string; top: boolean }[] {
  const seen = new Set<string>();
  return MockExhibits.parse(body)
    .flatMap((p) => (p.kind === "text" ? InlineText.paragraphs(p.text).map(InlineText.heading) : []))
    .flatMap((text) => {
      if (!text) return [];
      const id = InlineText.slug(text);
      if (seen.has(id)) return [];
      seen.add(id);
      return [{ text, id, top: /^class\s+\d/i.test(text) }];
    });
}

function Contents({ body }: { body: string }) {
  return (
    <ol className="grid gap-0.5">
      {sectionsOf(body).map((s) => (
        <li key={s.id}>
          <a href={`#${s.id}`} className={`${LINK} block ${s.top ? "mt-2 font-semibold" : "pl-4"}`}>
            <Inline text={s.text} />
          </a>
        </li>
      ))}
    </ol>
  );
}

/** One reading's notes: the text in a reading column, its contents and the other readings with notes beside it, previous and next below. */
export function NotesReader({ curriculum, readingId, body: raw, noted }: { curriculum: Curriculum; readingId: string; body: string; noted: readonly string[] }) {
  // The notes open with the module's name in bold ("**Equity Investments, Learning Module 1: …**"): the page title already says it.
  const body = raw.replace(/^\s*\*\*[^*\n]*Learning Module[^*\n]*\*\*\s*\n/, "");
  const reading = curriculum.reading(readingId)!;
  const subject = curriculum.subjects.find((s) => s.code === reading.subject);
  const at = noted.indexOf(readingId);
  const [prev, next] = [noted[at - 1], noted[at + 1]].map((id) => (id ? { id, reading: curriculum.reading(id)! } : null));
  const bySubject = curriculum.subjects
    .map((s) => ({ s, ids: noted.filter((id) => curriculum.reading(id)?.subject === s.code) }))
    .filter((g) => g.ids.length > 0);

  return (
    <div className="grid justify-center gap-8 lg:grid-cols-[minmax(0,52rem)_18rem]">
      <article className="min-w-0 rounded-3xl border border-ink/10 bg-canvas/70 p-6 backdrop-blur-md sm:p-10 print:border-0 print:p-0">
        <p className="text-sm text-muted">
          {subject?.name} · Reading {reading.n}
        </p>
        <h1 className="mt-1 text-3xl font-normal italic sm:text-4xl">{reading.title}</h1>
        <div className="mt-5 flex flex-wrap gap-2 print:hidden">
          <a href={`/student?tab=syllabus`} className="inline-flex h-9 items-center gap-2 rounded-btn border border-line px-4 text-sm hover:border-quant/60">
            <ListTree aria-hidden strokeWidth={1.75} className="size-4" />
            Open in syllabus
          </a>
          <PrintButton className="h-9 rounded-btn border border-line px-4 text-sm hover:border-quant/60" />
        </div>
        <details className="mt-6 rounded-xl border border-line p-3 lg:hidden print:hidden">
          <summary className="cursor-pointer text-sm font-semibold">Contents</summary>
          <div className="mt-2">
            <Contents body={body} />
          </div>
        </details>
        <ExhibitText text={body} headings className="mt-8 text-base" />
        <nav aria-label="Other readings" className="mt-12 grid gap-3 border-t border-line pt-6 sm:grid-cols-2 print:hidden">
          {prev ? (
            <a href={`/student/notes?reading=${prev.id}`} className="group flex items-center gap-3 rounded-xl border border-line p-4 hover:border-quant/60">
              <ChevronLeft aria-hidden strokeWidth={1.75} className="size-5 shrink-0 text-muted transition-transform group-hover:-translate-x-0.5" />
              <span className="min-w-0">
                <span className="block text-xs text-muted">Previous · Reading {prev.reading.n}</span>
                <span className="block truncate text-sm font-semibold">{prev.reading.title}</span>
              </span>
            </a>
          ) : (
            <span />
          )}
          {next && (
            <a href={`/student/notes?reading=${next.id}`} className="group flex items-center justify-end gap-3 rounded-xl border border-line p-4 text-right hover:border-quant/60">
              <span className="min-w-0">
                <span className="block text-xs text-muted">Next · Reading {next.reading.n}</span>
                <span className="block truncate text-sm font-semibold">{next.reading.title}</span>
              </span>
              <ChevronRight aria-hidden strokeWidth={1.75} className="size-5 shrink-0 text-muted transition-transform group-hover:translate-x-0.5" />
            </a>
          )}
        </nav>
      </article>

      <aside className="grid content-start gap-6 lg:sticky lg:top-24 lg:max-h-[calc(100svh-7rem)] lg:overflow-y-auto print:hidden">
        <section aria-labelledby="contents" className="hidden rounded-3xl border border-ink/10 bg-canvas/70 p-5 backdrop-blur-md lg:block">
          <h2 id="contents" className="px-2 text-lg font-normal italic">
            Contents
          </h2>
          <div className="mt-2">
            <Contents body={body} />
          </div>
        </section>
        <section aria-labelledby="readings" className="rounded-3xl border border-ink/10 bg-canvas/70 p-5 backdrop-blur-md">
          <h2 id="readings" className="px-2 text-lg font-normal italic">
            Readings
          </h2>
          {bySubject.map(({ s, ids }) => (
            <div key={s.code} className="mt-3">
              <p className="px-2 text-xs text-muted">{s.name}</p>
              <ul className="mt-1 grid gap-0.5">
                {ids.map((id) => {
                  const r = curriculum.reading(id)!;
                  const current = id === readingId;
                  return (
                    <li key={id}>
                      <a href={`/student/notes?reading=${id}`} aria-current={current ? "page" : undefined} className={`${LINK} flex gap-2 ${current ? "bg-ink/10 font-semibold text-ink" : ""}`}>
                        <span className="w-5 shrink-0 font-mono text-muted">{r.n}</span>
                        <span className="min-w-0">{r.title}</span>
                      </a>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </section>
      </aside>
    </div>
  );
}
