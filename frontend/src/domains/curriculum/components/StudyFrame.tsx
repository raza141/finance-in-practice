import "server-only";

import type { ReactNode } from "react";

import { MockRepository } from "@/domains/mocks/server/MockRepository";

import { CurriculumRepository } from "../server/CurriculumRepository";
import { NotesBar } from "./NotesBar";
import { READING_PREPAINT } from "./NotesClient";

/** The readings with notes or end-of-chapter practice, in syllabus order: what /student/study lists and opens first. */
export async function studyReadings(syllabusId: string, level: 2 | 3) {
  const curricula = CurriculumRepository.fromEnv();
  const mocks = MockRepository.fromEnv();
  if (!curricula || !mocks) return null;
  const [curriculum, noted, eoc] = await Promise.all([
    curricula.load(syllabusId),
    curricula.notedReadings(syllabusId),
    mocks.eocChapters(level),
  ]);
  if (!curriculum) return null;
  const titles = new Set(eoc);
  const ids = curriculum.readings
    .filter(
      (r) =>
        noted.includes(curriculum.readingId(r)) ||
        titles.has(r.title.trim().toLowerCase()),
    )
    .map((r) => curriculum.readingId(r));
  return { curriculum, noted, ids };
}

export function StudyFrame({
  me,
  children,
}: {
  me: { name: string; email: string };
  children: ReactNode;
}) {
  // -mt-20 cancels the layout's navbar padding: the page brings the portal's own bar, inside the reading sheet so it takes
  // the page's colour (brand §0). No moving backdrop behind reading (brand §8).
  return (
    <div
      id="reading"
      data-reading="paper"
      suppressHydrationWarning
      className="relative -mt-20 min-h-screen bg-canvas print:mt-0 print:bg-white"
    >
      {/* As HTML, not a React <script>: it runs once while the page first parses (no flash of the default look); React never
          renders it on the client, where ReadingTools paints the look instead. */}
      <div
        hidden
        dangerouslySetInnerHTML={{
          __html: `<script>${READING_PREPAINT}</script>`,
        }}
      />
      <NotesBar me={me} />
      <div
        aria-hidden
        className="reading-progress fixed inset-x-0 top-16 z-30 h-0.5 bg-ink/40 print:hidden"
      />
      <main className="page-container pt-8 pb-28 lg:pt-12 lg:pb-16 print:p-0">
        {children}
      </main>
    </div>
  );
}

export const NOTHING_YET = (
  <p className="mx-auto max-w-3xl rounded-2xl border border-line bg-surface/60 p-6 text-muted">
    Your tutor&apos;s notes appear here as they are added.
  </p>
);
