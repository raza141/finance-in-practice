import { redirect } from "next/navigation";

import { studyHref } from "@/domains/curriculum/components/NotesReader";
import {
  NOTHING_YET,
  StudyFrame,
  studyReadings,
} from "@/domains/curriculum/components/StudyFrame";
import { NotesAccess } from "@/domains/curriculum/services/NotesAccess";
import { StudentAuth } from "@/domains/students/server/StudentAuth";

/** The Study tab: opens the first reading with notes or practice. */
export default async function StudyPage() {
  const student = await StudentAuth.current();
  if (!student) redirect("/student");
  const syllabusId = NotesAccess.syllabus(student.courses, "");
  const found = syllabusId
    ? await studyReadings(syllabusId, syllabusId.startsWith("L3") ? 3 : 2)
    : null;
  if (found?.ids[0]) redirect(studyHref(found.ids[0]));
  return (
    <StudyFrame me={{ name: student.name, email: student.email }}>
      {NOTHING_YET}
    </StudyFrame>
  );
}
