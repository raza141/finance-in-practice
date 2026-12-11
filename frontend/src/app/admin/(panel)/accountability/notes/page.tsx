import type { Metadata } from "next";

import { FIELD } from "@/domains/admin/components/FormField";
import { PageHeader, SECONDARY_ACTION } from "@/domains/admin/components/PageHeader";
import { AdminAuth } from "@/domains/admin/server/AdminAuth";
import { ReadingNoteForm } from "@/domains/curriculum/components/ReadingNoteForm";
import { CurriculumRepository } from "@/domains/curriculum/server/CurriculumRepository";
import { Curriculum } from "@/domains/curriculum/services/Curriculum";

export const metadata: Metadata = { title: "Reading notes" };

const one = (v: string | string[] | undefined) => (typeof v === "string" ? v : "");

/** The tutor's class notes on a syllabus reading: pick the reading, edit its text. Students see them under that reading. Owner only. */
export default async function ReadingNotesPage({ searchParams }: PageProps<"/admin/accountability/notes">) {
  await AdminAuth.requireOwner();
  const repo = CurriculumRepository.fromEnv();
  if (!repo) return <p role="alert" className="text-sm text-gold">Database not configured.</p>;
  const params = await searchParams;
  const ids = Object.values(Curriculum.CURRENT);
  const readingId = one(params.reading);
  const [curricula, noted, note] = await Promise.all([
    Promise.all(ids.map((id) => repo.load(id))),
    Promise.all(ids.map((id) => repo.notedReadings(id))).then((all) => new Set(all.flat())),
    readingId ? repo.note(readingId) : null,
  ]);
  const owner = curricula.find((c) => c?.reading(readingId));

  return (
    <div className="max-w-4xl">
      <PageHeader title="Reading notes" />
      <form className="mt-6 flex flex-wrap items-end gap-2">
        <label className="min-w-0 flex-1">
          <span className="text-xs text-muted">Reading</span>
          <select name="reading" defaultValue={readingId} className={FIELD}>
            <option value="">Pick a reading</option>
            {curricula.map(
              (c) =>
                c && (
                  <optgroup key={c.prefix} label={`Level ${c.level} ${c.data.year}`}>
                    {c.readings.map((r) => (
                      <option key={r.n} value={c.readingId(r)}>
                        {`${r.n}. ${r.title}${noted.has(c.readingId(r)) ? " (notes)" : ""}`}
                      </option>
                    ))}
                  </optgroup>
                ),
            )}
          </select>
        </label>
        <button type="submit" className={SECONDARY_ACTION}>
          Open
        </button>
      </form>

      {owner && <ReadingNoteForm key={readingId} readingId={readingId} title={owner.reading(readingId)!.title} body={note?.body ?? ""} />}
    </div>
  );
}
