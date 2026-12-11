import "katex/dist/katex.min.css";

import type { Metadata } from "next";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";

import { NotesBar } from "@/domains/curriculum/components/NotesBar";
import { READING_PREPAINT } from "@/domains/curriculum/components/NotesClient";
import { NotesReader } from "@/domains/curriculum/components/NotesReader";
import { CurriculumRepository } from "@/domains/curriculum/server/CurriculumRepository";
import { NotesAccess } from "@/domains/curriculum/services/NotesAccess";
import { StudentAuth } from "@/domains/students/server/StudentAuth";

export const metadata: Metadata = {
  title: "Notes",
  robots: { index: false, follow: false },
};

/** The tutor's class notes, one reading per page: three small queries (the syllabus, which readings have notes, this one's text). */
export default async function NotesPage({
  searchParams,
}: {
  searchParams: Promise<{ reading?: string | string[] }>;
}) {
  const [student, params] = await Promise.all([
    StudentAuth.current(),
    searchParams,
  ]);
  if (!student) redirect("/student");
  const asked = typeof params.reading === "string" ? params.reading : "";
  const syllabusId = NotesAccess.syllabus(student.courses, asked);
  const repo = CurriculumRepository.fromEnv();
  const frame = (children: ReactNode) => (
    // -mt-20 cancels the layout's navbar padding: the page brings the portal's own bar, inside the reading sheet so it takes
    // the page's colour (brand §0). No moving backdrop behind reading (brand §8).
    <div
      id="reading"
      data-reading="paper"
      suppressHydrationWarning
      className="relative -mt-20 min-h-screen bg-canvas print:mt-0 print:bg-white"
    >
      <script dangerouslySetInnerHTML={{ __html: READING_PREPAINT }} />
      <NotesBar me={{ name: student.name, email: student.email }} />
      <div
        aria-hidden
        className="reading-progress fixed inset-x-0 top-16 z-30 h-0.5 bg-ink/40 print:hidden"
      />
      <main className="page-container pt-8 pb-28 lg:pt-12 lg:pb-16 print:p-0">
        {children}
      </main>
    </div>
  );
  const none = frame(
    <p className="mx-auto max-w-3xl rounded-2xl border border-line bg-surface/60 p-6 text-muted">
      Your tutor&apos;s notes appear here as they are added.
    </p>,
  );
  if (!syllabusId || !repo) return none;

  const [curriculum, noted, note] = await Promise.all([
    repo.load(syllabusId),
    repo.notedReadings(syllabusId),
    asked.startsWith(`${syllabusId}.`) ? repo.note(asked) : null,
  ]);
  if (!curriculum) return none;
  const ordered = curriculum.readings
    .map((r) => curriculum.readingId(r))
    .filter((id) => noted.includes(id));
  if (!note)
    return ordered[0] ? redirect(`/student/notes?reading=${ordered[0]}`) : none;
  return frame(
    <NotesReader
      curriculum={curriculum}
      readingId={asked}
      body={note.body}
      noted={ordered}
      reader={student.name}
    />,
  );
}
