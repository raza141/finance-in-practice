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
  StudyFrame,
  studyReadings,
} from "@/domains/curriculum/components/StudyFrame";
import { CurriculumRepository } from "@/domains/curriculum/server/CurriculumRepository";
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
  const me = { name: student.name, email: student.email };
  const syllabusId = NotesAccess.syllabus(student.courses, readingId);
  const level = syllabusId?.startsWith("L3") ? 3 : 2;
  const found = syllabusId ? await studyReadings(syllabusId, level) : null;
  if (!syllabusId || !found)
    return <StudyFrame me={me}>{NOTHING_YET}</StudyFrame>;
  const { curriculum, noted, ids } = found;
  const reading = curriculum.reading(readingId);
  if (!reading || !ids.includes(readingId))
    return ids[0] ? (
      redirect(studyHref(ids[0]))
    ) : (
      <StudyFrame me={me}>{NOTHING_YET}</StudyFrame>
    );

  const mocks = MockRepository.fromEnv()!;
  const asked: ReadingPart = query.part === "practice" ? "practice" : "notes";
  const [note, sets, scores] = await Promise.all([
    noted.includes(readingId)
      ? CurriculumRepository.fromEnv()!.note(readingId)
      : null,
    mocks.eocQuestions(level, reading.title).then(EocSets.group),
    asked === "practice"
      ? mocks.eocScores(
          student.id,
          EocSets.SOURCE,
          EocSets.title(reading.n, ""),
        )
      : [],
  ]);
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
    <StudyFrame me={me}>
      <NotesReader
        curriculum={curriculum}
        readingId={readingId}
        body={note?.body ?? null}
        practice={practiceViews(sets, reading.n, scores)}
        part={part}
        noted={ids}
        reader={student.name}
      />
    </StudyFrame>
  );
}
