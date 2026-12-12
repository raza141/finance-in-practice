import "server-only";

import { PortalCache } from "@/core/cache/PortalCache";
import { MockRepository } from "@/domains/mocks/server/MockRepository";
import { MockNotebook } from "@/domains/mocks/services/MockNotebook";

import { Curriculum } from "../services/Curriculum";
import { CurriculumRepository } from "./CurriculumRepository";
import { LosProgressRepository } from "./LosProgressRepository";

/** What the Study pages (and Home's study rows) read, through PortalCache: opening them again doesn't wake the database. */
export class StudyContent {
  private static readonly curriculumData = PortalCache.content("curriculum", async (id: string) => (await CurriculumRepository.fromEnv()?.load(id))?.data ?? null);
  static readonly notedReadings = PortalCache.content("noted", async (syllabusId: string) => (await CurriculumRepository.fromEnv()?.notedReadings(syllabusId)) ?? []);
  static readonly eocReadings = PortalCache.content("eoc-readings", async (syllabusId: string) => (await MockRepository.fromEnv()?.eocReadings(syllabusId)) ?? []);
  static readonly note = PortalCache.content("note", async (readingId: string) => (await CurriculumRepository.fromEnv()?.note(readingId)) ?? null);
  static readonly formulaSubjects = PortalCache.content("formula-subjects", async (syllabusId: string) => (await CurriculumRepository.fromEnv()?.formulaSubjects(syllabusId)) ?? []);
  static readonly formulaSheet = PortalCache.content("formula-sheet", async (syllabusId: string, subject: string) => (await CurriculumRepository.fromEnv()?.formulaSheet(syllabusId, subject)) ?? null);
  static readonly eocQuestions = PortalCache.content("eoc-questions", async (readingId: string) => (await MockRepository.fromEnv()?.eocQuestions(readingId)) ?? []);

  static async curriculum(id: string): Promise<Curriculum | null> {
    const data = await StudyContent.curriculumData(id);
    return data ? new Curriculum(data) : null;
  }

  static marks(clientId: string) {
    return PortalCache.student(clientId, "los-marks", async () =>
      ((await LosProgressRepository.fromEnv()?.marks(clientId)) ?? []).map(({ losId, confidence, ask, note }) => ({ losId, confidence, ask, note })),
    );
  }

  static canMark(clientId: string, level: number) {
    return PortalCache.student(clientId, `can-mark:${level}`, async () => (await LosProgressRepository.fromEnv()?.canMark(clientId, level)) ?? false);
  }

  static eocSummary(clientId: string, syllabusId: string) {
    return PortalCache.student(clientId, `eoc-summary:${syllabusId}`, async () => (await MockRepository.fromEnv()?.eocSummary(clientId, syllabusId)) ?? {});
  }

  /** When each mistakes-notebook question was last met and its right-in-a-row count: Home's due row. Due-ness is worked out per view. */
  static notebook(clientId: string) {
    return PortalCache.student(clientId, "notebook", async () =>
      MockNotebook.build((await MockRepository.fromEnv()?.notebookRows(clientId)) ?? []).map(({ at, streak }) => ({ at, streak })),
    );
  }

  static eocScores(clientId: string, readingId: string) {
    return PortalCache.student(clientId, `eoc-scores:${readingId}`, async () => (await MockRepository.fromEnv()?.eocScores(clientId, readingId)) ?? []);
  }
}
