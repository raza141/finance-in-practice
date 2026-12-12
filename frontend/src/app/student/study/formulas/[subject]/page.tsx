import "katex/dist/katex.min.css";

import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";

import { FormulaSheet, studyHref } from "@/domains/curriculum/components/NotesReader";
import { StudyContent } from "@/domains/curriculum/server/StudyContent";
import { NotesAccess } from "@/domains/curriculum/services/NotesAccess";
import { StudentAuth } from "@/domains/students/server/StudentAuth";

export const metadata: Metadata = {
  title: "Formula sheet",
  robots: { index: false, follow: false },
};

/** One book's formula sheet ("EQ"), for a student who may read that level's notes. `?from=` is the reading to go back to. */
export default async function FormulaSheetPage({
  params,
  searchParams,
}: {
  params: Promise<{ subject: string }>;
  searchParams: Promise<{ from?: string | string[] }>;
}) {
  const [student, { subject }, { from }] = await Promise.all([StudentAuth.current(), params, searchParams]);
  if (!student) redirect("/student");
  const syllabusId = NotesAccess.syllabus(student.courses, "");
  if (!syllabusId || !/^[A-Z]{2,5}$/.test(subject)) notFound();
  const [curriculum, body] = await Promise.all([StudyContent.curriculum(syllabusId), StudyContent.formulaSheet(syllabusId, subject)]);
  const name = curriculum?.subjects.find((s) => s.code === subject)?.name;
  if (!body || !name) notFound();
  const back = typeof from === "string" && curriculum?.reading(from)?.subject === subject ? studyHref(from) : null;
  return <FormulaSheet code={subject} subject={name} body={body} reader={student.name} back={back} />;
}
