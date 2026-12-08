/** One learning outcome statement. `id` is its code in the year's numbering ("19d"; Level III's are ours, the outlines print none). */
export interface Los {
  id: string;
  text: string;
}

export interface Reading {
  n: number;
  /** Topic code, the same as QuestionTaxonomy's (QM … ETH). */
  subject: string;
  title: string;
  los: Los[];
  /** Set while the LOS aren't in yet (the 2027 Ethics Standards). */
  todo?: string;
  /** The 2026 reading number, where the 2027 number differs. */
  from2026?: number;
}

export interface Subject {
  code: string;
  name: string;
  /** Exam weight range, in percent. */
  weightMin: number;
  weightMax: number;
}

export interface CurriculumData {
  program: string;
  /** Absent on the first upload (L2.2027): Level II. */
  level?: 2 | 3;
  year: number;
  source: string;
  subjects: Subject[];
  readings: Reading[];
}

/** How sure the student is of an LOS: red, gold, emerald (docs/brand.md). No row means not started. */
export type Confidence = "weak" | "building" | "strong";

/** A student's own mark on one LOS (student_los_progress, 081). */
export interface LosMark {
  losId: string;
  confidence: Confidence | null;
  /** "Ask in session": the student wants this LOS covered in their next 1-on-1. */
  ask: boolean;
  note: string | null;
  updatedAt: string;
}

/** One "Ask in session" LOS on the Tutor Board, with the student it belongs to. */
export interface AskItem {
  clientId: string;
  name: string;
  losId: string;
  note: string | null;
  updatedAt: string;
}

/** Logged time against a subject's exam weight; `status` is set only once there's enough time to judge. */
export interface WeightShare {
  code: string;
  minutes: number;
  /** Share of all logged minutes, in percent. */
  percent: number;
  status: "under" | "over" | null;
}
