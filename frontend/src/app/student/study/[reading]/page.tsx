import "katex/dist/katex.min.css";

import type { Metadata } from "next";
import { redirect } from "next/navigation";

import {
  NotesReader,
  type ReadingPart,
  studyHref,
} from "@/domains/curriculum/components/NotesReader";
import { practiceViews } from "@/domains/curriculum/components/practiceViews";
import {
  NOTHING_YET,
  studyReadings,
} from "@/domains/curriculum/components/StudyFrame";
import { ReadingLos } from "@/domains/curriculum/components/ReadingLos";
import { CurriculumRepository } from "@/domains/curriculum/server/CurriculumRepository";
import { LosProgressRepository } from "@/domains/curriculum/server/LosProgressRepository";
import { EocSets } from "@/domains/curriculum/services/EocSets";
import { NotesAccess } from "@/domains/curriculum/services/NotesAccess";
import { MockRepository } from "@/domains/mocks/server/MockRepository";
import { StudentAuth } from "@/domains/students/server/StudentAuth";

export const metadata: Metadata = {
  title: "Study",
  robots: { index: false, follow: false },
};

/** One reading: its notes, or ?part=practice its end-of-chapter cases. A handful of small queries, one per part shown. */
export default async function StudyReadingPage({
  params,
  searchParams,
}: {
  params: Promise<{ reading: string }>;
  searchParams: Promise<{ part?: string | string[] }>;
}) {
  const [student, { reading: readingId }, query] = await Promise.all([
    StudentAuth.current(),
    params,
    searchParams,
  ]);
  if (!student) redirect("/student");
  const syllabusId = NotesAccess.syllabus(student.courses, readingId);
  const found = syllabusId ? await studyReadings(syllabusId) : null;
  if (!syllabusId || !found) return NOTHING_YET;
  const { curriculum, noted, ids } = found;
  const reading = curriculum.reading(readingId);
  if (!reading || !ids.includes(readingId))
    return ids[0] ? redirect(studyHref(ids[0])) : NOTHING_YET;

  const mocks = MockRepository.fromEnv()!;
  const asked: ReadingPart = query.part === "practice" ? "practice" : "notes";
  const progressRepo = LosProgressRepository.fromEnv();
  const [note, sets, scores, marks, summary, canMark] = await Promise.all([
    noted.includes(readingId)
      ? CurriculumRepository.fromEnv()!.note(readingId)
      : null,
    mocks.eocQuestions(readingId).then(EocSets.group),
    asked === "practice"
      ? mocks.eocScores(student.id, readingId)
      : [],
    progressRepo?.marks(student.id) ?? [],
    mocks.eocSummary(student.id, syllabusId),
    asked === "notes" && !!progressRepo && progressRepo.canMark(student.id, curriculum.level),
  ]);
  // Each listed reading's line under All readings: practice cases finished, LOS marked.
  const markedLos = new Set(marks.filter((m) => m.confidence).map((m) => m.losId));
  const progress = Object.fromEntries(
    ids.map((id) => {
      const r = curriculum.reading(id)!;
      const p = summary[id];
      const marked = r.los.filter((l) => markedLos.has(curriculum.losId(l))).length;
      return [id, [p && `Practice ${p.done}/${p.cases}`, r.los.length > 0 && `LOS ${marked}/${r.los.length}`].filter(Boolean).join(" · ")];
    }),
  );
  const los = reading.los.map((l) => ({ id: curriculum.losId(l), los: l }));
  const mine = new Set(los.map((l) => l.id));
  // A part the reading hasn't got opens the other one.
  const part: ReadingPart =
    asked === "practice"
      ? sets.length
        ? "practice"
        : "notes"
      : note
        ? "notes"
        : "practice";
  if (part !== asked) redirect(studyHref(readingId, part));
  return (
    <NotesReader
      curriculum={curriculum}
      readingId={readingId}
      body={note?.body ?? null}
      practice={practiceViews(sets, reading.n, scores)}
      part={part}
      noted={ids}
      reader={student.name}
      progress={progress}
      mixed={Object.values(summary).filter((p) => p.done > 0).length >= 2}
      los={
        los.length > 0 && (
          <ReadingLos
            los={los}
            canMark={canMark}
            marks={Object.fromEntries(
              marks.filter((m) => mine.has(m.losId)).map((m) => [m.losId, { confidence: m.confidence, ask: m.ask, note: m.note }]),
            )}
          />
        )
      }
    />
  );
}
