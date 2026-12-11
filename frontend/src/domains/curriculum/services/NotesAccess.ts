import { StudyGoalContract } from "@/domains/accountability/services/StudyGoalContract";

import { Curriculum } from "./Curriculum";

/**
 * Who may read the tutor's notes: a student with a live course at that level (batch access ended = left out of `courses`).
 * ponytail: the one gate. When notes go on sale, a bought grant (access_grants, product 'notes') is checked here too.
 */
export class NotesAccess {
  static levels(courses: readonly string[]): (2 | 3)[] {
    return ([2, 3] as const).filter((level) =>
      courses.includes(StudyGoalContract.SELF_STUDY[level]),
    );
  }

  /** The syllabus ("L2.2027") whose notes the student may read, for a reading id or else their first level. */
  static syllabus(
    courses: readonly string[],
    readingId: string,
  ): string | undefined {
    const ids = NotesAccess.levels(courses).map(
      (level) => Curriculum.CURRENT[level],
    );
    const asked = Curriculum.idOf(readingId);
    return asked && ids.includes(asked) ? asked : ids[0];
  }
}
