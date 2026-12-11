import { StudyGoalContract } from "@/domains/accountability/services/StudyGoalContract";
import { QuestionTaxonomy } from "@/domains/questions/services/QuestionTaxonomy";

import type {
  Confidence,
  CurriculumData,
  Los,
  Reading,
  Subject,
  WeightShare,
} from "../types";

/**
 * One year's CFA Level II or III syllabus. The data is CFA Institute's text, so it never sits in git (the repo is
 * public): it lives in the curricula table (081), uploaded from this machine with
 * scripts/curriculum/extract-cfa-l2.mts / extract-cfa-l3.mts --sql, and is read by CurriculumRepository.
 *
 * Ids saved in the database carry level and year ("L2.2027.19", "L3.2027.4k"), so a later syllabus can sit
 * beside this one without old rows changing meaning. Pure.
 */
type RollupEntry = {
  topic: string | null;
  readingId: string | null;
  minutes: number;
  date?: string;
  kind?: string;
  attempted?: number | null;
  correct?: number | null;
};
export type Rollup = {
  reading: Record<number, number>;
  subject: Record<string, number>;
  eoc: Record<number, { attempted: number; correct: number }>;
  /** The latest day logged on each reading (YYYY-MM-DD). */
  last: Record<number, string>;
};

export class Curriculum {
  /** The syllabus the portal uses now, by level. */
  static readonly CURRENT: Readonly<Record<2 | 3, string>> = {
    2: "L2.2027",
    3: "L3.2027",
  };
  static readonly CONFIDENCES: readonly Confidence[] = [
    "weak",
    "building",
    "strong",
  ];
  /** Full statement, case-insensitive: "describe … and calculate …" counts too. */
  static readonly CALCULATION = /\b(calculate|compute|estimate|forecast)\b/i;
  /** No weight verdict before this much logged time: 10 hours. */
  static readonly WEIGHT_MIN_MINUTES = 600;
  static readonly READING_ID = StudyGoalContract.READING_ID;
  static readonly LOS_ID = /^L[23]\.\d{4}\.\d{1,2}[a-z]$/;

  /** As loaded, for handing to the syllabus page. */
  readonly data: CurriculumData;
  readonly level: 2 | 3;
  readonly prefix: string;
  readonly subjects: readonly Subject[];
  readonly readings: readonly Reading[];

  constructor(data: CurriculumData) {
    this.data = data;
    this.level = data.level ?? 2;
    this.prefix = `L${this.level}.${data.year}.`;
    this.subjects = data.subjects;
    this.readings = data.readings;
  }

  static isCalculation(los: Los): boolean {
    return Curriculum.CALCULATION.test(los.text);
  }

  /** The syllabus a saved reading or LOS id belongs to ("L3.2027.4k" → "L3.2027"). */
  static idOf(id: string): string | undefined {
    return /^(L[23]\.\d{4})\./.exec(id)?.[1];
  }

  /**
   * The topic code for a study log module name. Level II's log uses the bank's names ("Equity Investments" → EQ);
   * Level III's uses the volumes, which are the subjects' own names.
   */
  codeOf(topicName: string): string | undefined {
    if (this.level === 3)
      return this.subjects.find((s) => s.name === topicName)?.code;
    return QuestionTaxonomy.topicsFor(2).find((t) => t.name === topicName)
      ?.code;
  }

  /** The study log module for a subject code (EQ → "Equity Investments"; Level III: the subject's name). */
  moduleOf(code: string): string | undefined {
    if (this.level === 3)
      return this.subjects.find((s) => s.code === code)?.name;
    return QuestionTaxonomy.topicsFor(2).find((t) => t.code === code)?.name;
  }

  readingId(reading: Reading): string {
    return `${this.prefix}${reading.n}`;
  }

  losId(los: Los): string {
    return `${this.prefix}${los.id}`;
  }

  readingsOf(code: string): Reading[] {
    return this.readings.filter((r) => r.subject === code);
  }

  reading(id: string): Reading | undefined {
    if (!id.startsWith(this.prefix)) return undefined;
    const n = Number(id.slice(this.prefix.length));
    return this.readings.find((r) => r.n === n);
  }

  los(id: string): { los: Los; reading: Reading } | undefined {
    const m = /^(\d{1,2})[a-z]$/.exec(
      id.startsWith(this.prefix) ? id.slice(this.prefix.length) : "",
    );
    const reading = m
      ? this.readings.find((r) => r.n === Number(m[1]))
      : undefined;
    const los = reading?.los.find((l) => `${this.prefix}${l.id}` === id);
    return los && reading ? { los, reading } : undefined;
  }

  /** A study log reading must sit under the module it's logged against. */
  readingFits(readingId: string, topicName: string): boolean {
    const reading = this.reading(readingId);
    return !!reading && reading.subject === this.codeOf(topicName);
  }

  /**
   * Logged minutes by reading number and by subject code, EOC questions done and the last day studied by reading number. A subject
   * counts every entry logged under its module, with or without a reading; mock days (no module) count for none.
   * Readings of another syllabus are ignored.
   */
  rollup(entries: readonly RollupEntry[]): Rollup {
    const reading: Record<number, number> = {};
    const subject: Record<string, number> = {};
    const eoc: Rollup["eoc"] = {};
    const last: Rollup["last"] = {};
    for (const e of entries) {
      const code = e.topic ? this.codeOf(e.topic) : undefined;
      if (code) subject[code] = (subject[code] ?? 0) + e.minutes;
      const r = e.readingId ? this.reading(e.readingId) : undefined;
      if (r) reading[r.n] = (reading[r.n] ?? 0) + e.minutes;
      if (r && e.date && e.date > (last[r.n] ?? "")) last[r.n] = e.date;
      if (r && e.kind === "eoc" && e.attempted != null && e.correct != null) {
        const done = (eoc[r.n] ??= { attempted: 0, correct: 0 });
        done.attempted += e.attempted;
        done.correct += e.correct;
      }
    }
    return { reading, subject, eoc, last };
  }

  /**
   * Each subject's share of logged minutes against its exam weight. Under or over shows only once there's
   * WEIGHT_MIN_MINUTES in all and the share is outside the subject's range.
   */
  weightShares(minutesByCode: Readonly<Record<string, number>>): WeightShare[] {
    const total = Object.values(minutesByCode).reduce((n, m) => n + m, 0);
    return this.subjects.map((s) => {
      const minutes = minutesByCode[s.code] ?? 0;
      const percent = total ? (minutes / total) * 100 : 0;
      const judged = total >= Curriculum.WEIGHT_MIN_MINUTES;
      const status = !judged
        ? null
        : percent < s.weightMin
          ? "under"
          : percent > s.weightMax
            ? "over"
            : null;
      return { code: s.code, minutes, percent, status };
    });
  }
}
