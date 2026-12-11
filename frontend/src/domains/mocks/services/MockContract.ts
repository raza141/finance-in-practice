import { CsvText } from "@/domains/journal/services/ChartData";

import { MockExhibits } from "./MockExhibits";
import type { AccessGrantInput, AccessProduct, CfaLevel, MockAccess, MockAudience, MockExamInput, MockQuestionInput, MockResponse, MockType, OptionLetter, PoolQuestion, QuestionDifficulty, QuestionFormat, QuestionKind, QuestionTags, QuestionUsage, BankFilter } from "../types";

/** How many random questions to draw per topic, plus questions ticked by hand; `chapter` limits the draw to that chapter ("": all); nothing `avoid`'s clients have already met goes in. */
export type PoolPick = { quotas: { topic: string; count: number }[]; ids: string[]; avoid: string[] } & Partial<BankFilter>;

export type SheetResult = { ok: true; questions: MockQuestionInput[] } | { ok: false; errors: string[] };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Header cell -> field, after lower-casing and dropping "(Optional)", spaces and underscores. */
const COLUMNS = {
  number: "number",
  no: "number",
  topic: "topic",
  chapter: "chapter",
  usage: "usage",
  level: "level",
  vignette: "vignette",
  question: "question",
  optiona: "a",
  optionb: "b",
  optionc: "c",
  correctoption: "correct",
  correct: "correct",
  explanation: "explanation",
  whya: "whyA",
  whyb: "whyB",
  whyc: "whyC",
  book: "source",
  source: "source",
  session: "session",
  difficulty: "difficulty",
  type: "kind",
  kind: "kind",
  format: "format",
  points: "points",
  template: "template",
} as const;
type Column = (typeof COLUMNS)[keyof typeof COLUMNS];
const REQUIRED: Column[] = ["topic", "question", "a", "b", "c", "correct"];

/** Admin input for mock exams: the exam form, the question sheet, and a student's answers. */
export class MockContract {
  static readonly TYPES: Record<MockType, string> = {
    book: "Book specific",
    topic: "Topic specific",
    chapter: "End of chapter",
    random: "Random mock",
    full: "Full syllabus",
  };
  static readonly AUDIENCES: Record<MockAudience, string> = {
    all: "All students",
    course: "Students on certain courses",
    clients: "Only students with a grant",
  };
  static readonly PRODUCTS: Record<AccessProduct, string> = {
    mocks: "All mocks",
    practice: "Topic practice",
    builder: "Build own sets",
  };
  /** How a WhatsApp message names a product given to a student. */
  static readonly PRODUCT_NAMES: Record<AccessProduct, string> = { mocks: "all mock exams", practice: "topic practice", builder: "building your own practice sets" };
  static readonly DIFFICULTIES: Record<QuestionDifficulty, string> = { easy: "Easy", medium: "Medium", hard: "Hard" };
  static readonly KINDS: Record<QuestionKind, string> = { fundamental: "Fundamental", formula: "Formula" };
  /** The exam sitting: "2025 S1". */
  static readonly SESSION = /^\d{4} S[12]$/;
  /** The bank's topic names, one spelling each, as the live bank already uses them; a short form uploads as the full one. */
  static readonly TOPICS = [
    "Ethics",
    "Quantitative Methods",
    "Economics",
    "Financial Statement Analysis",
    "Corporate Issuers",
    "Equity",
    "Fixed Income",
    "Derivatives",
    "Alternative Investments",
    "Portfolio Management",
    // Level III, as StudyGoalContract.LEVEL_III_MODULES names them (Ethics is shared).
    "Asset Allocation",
    "Portfolio Construction",
    "Performance Measurement",
    "Derivatives and Risk Management",
    "Portfolio Management Pathway",
  ] as const;
  private static readonly TOPIC_NAMES: Record<string, string> = {
    "ethical and professional standards": "Ethics",
    quant: "Quantitative Methods",
    fsa: "Financial Statement Analysis",
    "equity investments": "Equity",
    alternatives: "Alternative Investments",
    pm: "Portfolio Management",
  };

  /** "fsa", "Financial Statement Analysis" → "Financial Statement Analysis"; null for a name off the list. */
  static topic(raw: string): string | null {
    const key = raw.trim().toLowerCase();
    return MockContract.TOPIC_NAMES[key] ?? MockContract.TOPICS.find((t) => t.toLowerCase() === key) ?? null;
  }
  static readonly FILTER_KEYS = ["chapter", "source", "session", "difficulty", "kind"] as const;
  static readonly USAGES: Record<QuestionUsage, string> = {
    mock: "Mocks only",
    practice: "Practice only",
    both: "Mocks and practice",
  };
  static readonly LEVELS: Record<CfaLevel, string> = { 1: "CFA Level I", 2: "CFA Level II", 3: "CFA Level III" };
  /** A Level III multiple-choice question is worth 3 points, so its sets weigh the same as a 12-point written case. */
  static readonly MC_POINTS_L3 = 3;
  static readonly FORMATS: Record<QuestionFormat, string> = { mc: "Multiple choice", cr: "Written answer" };
  static readonly MAX_ANSWER = 20000;
  static readonly MAX_PART_POINTS = 60;
  static readonly LETTERS: readonly OptionLetter[] = ["A", "B", "C"];
  static readonly MAX_QUESTIONS = 500;
  /** The optional break between a full mock's sessions (the CFA exam's is about 30 minutes). */
  static readonly BREAK_MINUTES = 30;

  /** A full-syllabus mock sits like the CFA exam: two timed sessions, each the mock's duration. Every other type is one sitting. */
  static sessions(mock: { mockType: MockType }): 1 | 2 {
    return mock.mockType === "full" ? 2 : 1;
  }

  /** An attempt's sittings: a retake of mistakes is always one, however the mock is split. */
  static attemptSessions(mock: { mockType: MockType }, attempt: { questionIds: string[] | null }): 1 | 2 {
    return attempt.questionIds ? 1 : MockContract.sessions(mock);
  }

  static readonly MAX_NOTES = 5000;
  /** Questions in a weakest-topic drill. */
  static readonly DRILL_SIZE = 10;
  /** The most questions a student's own set may ask for. */
  static readonly BUILD_MAX = 90;
  /** The CFA exam's pace: Level I is 135 minutes for 90 questions, Level II 132 minutes for 44 (11 item sets). Level III mixes sets and written cases; 3 is a starting point the admin adjusts. */
  static readonly MINUTES_PER_QUESTION: Record<CfaLevel, number> = { 1: 1.5, 2: 3, 3: 3 };

  /** The suggested duration for `count` questions; a full mock's is per session, so half the questions. */
  static minutes(count: number, mockType: MockType, level: CfaLevel = 1): number {
    const sitting = MockContract.sessions({ mockType }) === 2 ? Math.ceil(count / 2) : count;
    return Math.min(600, Math.max(1, Math.ceil(sitting * MockContract.MINUTES_PER_QUESTION[level])));
  }

  /** A mistakes retake's clock: the mock's own pace (both sessions' time over all its questions) for `count` of them. */
  static retakeMinutes(mock: { mockType: MockType; durationMinutes: number; questionCount: number }, count: number): number {
    return Math.min(600, Math.max(1, Math.ceil(count * MockContract.pace(mock))));
  }

  /** The mock's minutes per question: both sessions' time over all its questions. */
  static pace(mock: { mockType: MockType; durationMinutes: number; questionCount: number }): number {
    return (mock.durationMinutes * MockContract.sessions(mock)) / Math.max(1, mock.questionCount);
  }

  static isLevel(value: unknown): value is CfaLevel {
    return value === 1 || value === 2 || value === 3;
  }

  /** "2", "L2", "Level II", "II": blank or unknown is null. */
  static level(raw: string): CfaLevel | null {
    const v = raw.trim().toLowerCase().replace(/^(cfa\s*)?(level|l)\s*/, "");
    return v === "1" || v === "i" ? 1 : v === "2" || v === "ii" ? 2 : v === "3" || v === "iii" ? 3 : null;
  }

  /** "MC", "multiple choice", "CR", "written", "essay": blank or unknown is null. */
  static format(raw: string): QuestionFormat | null {
    const v = raw.trim().toLowerCase();
    return v === "mc" || v === "multiple choice" ? "mc" : v === "cr" || v === "written" || v === "written answer" || v === "essay" ? "cr" : null;
  }

  /** The bank's search: every word typed appears somewhere in the question, in any order and case. */
  static matches(q: Pick<PoolQuestion, "topic" | "chapter" | "vignette" | "question" | "options" | "explanation">, search: string): boolean {
    const text = [q.topic, q.chapter, q.vignette, q.question, ...q.options, q.explanation].join(" ").toLowerCase();
    return search.toLowerCase().split(/\s+/).every((word) => text.includes(word));
  }

  /** The bank filter from a form or the URL; values outside the tags' lists are dropped. */
  static parseFilter(get: (key: string) => string): BankFilter {
    const v = (k: string) => get(k).trim();
    const difficulty = v("difficulty").toLowerCase();
    const kind = v("kind").toLowerCase();
    return {
      chapter: v("chapter").slice(0, 200),
      source: v("source").slice(0, 120),
      session: MockContract.SESSION.test(v("session").toUpperCase()) ? v("session").toUpperCase() : "",
      difficulty: difficulty in MockContract.DIFFICULTIES ? (difficulty as QuestionDifficulty) : "",
      kind: kind in MockContract.KINDS ? (kind as QuestionKind) : "",
    };
  }

  /** Whether a bank question passes the filter: text fields ignore case and spaces at the ends, as the draw does. */
  static fits(q: Pick<PoolQuestion, "chapter" | keyof QuestionTags>, f: Partial<BankFilter>): boolean {
    return MockContract.FILTER_KEYS.every((k) => !f[k] || q[k].trim().toLowerCase() === f[k]!.trim().toLowerCase());
  }

  /** The filter dropdowns' choices. Here, not in the "use client" forms file, so server pages can call it. */
  static filterOptions(pool: Pick<PoolQuestion, "chapter" | "source" | "session">[]): { chapters: string[]; sources: string[]; sessions: string[] } {
    const distinct = (k: "chapter" | "source" | "session") => [...new Set(pool.map((q) => q[k].trim()).filter(Boolean))].sort();
    return { chapters: distinct("chapter"), sources: distinct("source"), sessions: distinct("session") };
  }

  /** The filter's set fields, for a URL or hidden inputs. */
  static filterEntries(f: Partial<BankFilter>): [string, string][] {
    return MockContract.FILTER_KEYS.flatMap((k) => (f[k] ? [[k, f[k]!] as [string, string]] : []));
  }

  /** Topic and chapter sets are practice; the rest are mocks. */
  static isPractice(mockType: MockType): boolean {
    return mockType === "topic" || mockType === "chapter";
  }

  /** The bank questions an assessment of this type may use, so mock questions don't leak into practice. */
  static usages(mockType: MockType): QuestionUsage[] {
    return [MockContract.isPractice(mockType) ? "practice" : "mock", "both"];
  }

  static isUsage(value: unknown): value is QuestionUsage {
    return typeof value === "string" && value in MockContract.USAGES;
  }

  static isUuid(id: unknown): id is string {
    return typeof id === "string" && UUID.test(id);
  }

  static isLetter(value: unknown): value is OptionLetter {
    return value === "A" || value === "B" || value === "C";
  }

  /** `sourceKey`: the Design form names its field mockSource, as its bank filter already sends "source". */
  static parseExam(form: FormData, sourceKey = "source"): { ok: true; value: MockExamInput } | { ok: false; error: string } {
    const title = String(form.get("title") ?? "").trim();
    const mockType = String(form.get("mockType") ?? "");
    const source = String(form.get(sourceKey) ?? "").trim();
    const durationMinutes = Number(form.get("durationMinutes"));
    const level = Number(form.get("level") ?? 1);
    if (title.length < 3 || title.length > 120) return { ok: false, error: "The title needs 3 to 120 characters." };
    if (!(mockType in MockContract.TYPES)) return { ok: false, error: "Pick a mock type." };
    if (source.length > 120) return { ok: false, error: "Keep the book or source under 120 characters." };
    if (!Number.isInteger(durationMinutes) || durationMinutes < 1 || durationMinutes > 600) {
      return { ok: false, error: "The duration is whole minutes, 1 to 600." };
    }
    if (!MockContract.isLevel(level)) return { ok: false, error: "Pick the CFA level." };
    return { ok: true, value: { title, mockType: mockType as MockType, source, durationMinutes, level } };
  }

  /** A yyyy-mm-dd from a date field as that moment in Dubai: `end` is the last second of the day. */
  private static day(value: string, end = false): Date | null {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
    const date = new Date(`${value}T${end ? "23:59:59" : "00:00:00"}+04:00`);
    return Number.isNaN(date.getTime()) ? null : date;
  }

  /** The client page's grant form: `target` is a product or a mock's id. */
  static parseGrant(form: FormData): { ok: true; value: AccessGrantInput } | { ok: false; error: string } {
    const target = String(form.get("target") ?? "");
    const startsAt = MockContract.day(String(form.get("startsAt") ?? ""));
    const ends = String(form.get("endsAt") ?? "");
    const endsAt = ends ? MockContract.day(ends, true) : null;
    if (!(target in MockContract.PRODUCTS) && !MockContract.isUuid(target)) return { ok: false, error: "Choose what to grant." };
    if (!startsAt) return { ok: false, error: "Choose a start date." };
    if (ends && !endsAt) return { ok: false, error: "That end date isn't valid." };
    if (endsAt && endsAt <= startsAt) return { ok: false, error: "The end date is before the start date." };
    const what = target in MockContract.PRODUCTS ? { product: target as AccessProduct, mockId: null } : { product: null, mockId: target };
    return { ok: true, value: { ...what, startsAt, endsAt } };
  }

  /** The access form. Only the list the chosen audience uses is kept. Grant-only can start with nobody: a product grant or a purchase opens it. */
  static parseAccess(form: FormData): { ok: true; value: MockAccess } | { ok: false; error: string } {
    const audience = String(form.get("audience") ?? "");
    if (!(audience in MockContract.AUDIENCES)) return { ok: false, error: "Choose who can take this mock." };
    const courses = [...new Set(form.getAll("course").map((c) => String(c).trim()))].filter(Boolean).slice(0, 50);
    const clients = [...new Set(form.getAll("client").map(String))].filter(MockContract.isUuid);
    if (audience === "course" && !courses.length) return { ok: false, error: "Tick at least one course." };
    const ends = String(form.get("endsAt") ?? "");
    const endsAt = ends ? MockContract.day(ends, true) : null;
    if (ends && !endsAt) return { ok: false, error: "That end date isn't valid." };
    return {
      ok: true,
      value: { audience: audience as MockAudience, courses: audience === "course" ? courses : [], clients: audience === "clients" ? clients : [], endsAt },
    };
  }

  /** The add-from-bank form: a number per topic (blank or 0: none), ticked question ids, and optionally one chapter to draw from. */
  static parsePool(form: FormData): { ok: true; value: PoolPick } | { ok: false; error: string } {
    const counts = form.getAll("count").map((c) => String(c).trim());
    const seen = new Set<string>();
    const quotas: PoolPick["quotas"] = [];
    for (const [i, name] of form.getAll("topic").entries()) {
      const topic = String(name).trim();
      const count = counts[i] ? Number(counts[i]) : 0;
      if (!Number.isInteger(count) || count < 0) return { ok: false, error: `The number for ${topic} is a whole number.` };
      if (!topic || count === 0 || seen.has(topic.toLowerCase())) continue;
      seen.add(topic.toLowerCase());
      quotas.push({ topic, count });
    }
    const ids = [...new Set(form.getAll("q").map(String))].filter(MockContract.isUuid);
    const filter = MockContract.parseFilter((k) => String(form.get(k) ?? ""));
    const avoid = [...new Set(form.getAll("avoid").map(String))].filter(MockContract.isUuid);
    if (!quotas.length && !ids.length) return { ok: false, error: "Give a topic a number of questions, or tick some." };
    if (quotas.reduce((n, q) => n + q.count, 0) > MockContract.MAX_QUESTIONS || ids.length > MockContract.MAX_QUESTIONS) {
      return { ok: false, error: `At most ${MockContract.MAX_QUESTIONS} questions per mock.` };
    }
    return { ok: true, value: { quotas, ids, avoid, ...filter } };
  }

  /** One question's problems (sheet row or the admin's question form), as "Question is empty". */
  static questionProblems(at: (c: Column) => string): string[] {
    const problems: string[] = [];
    const number = Number(at("number"));
    if (at("number") && (!Number.isInteger(number) || number < 1 || number > MockContract.MAX_QUESTIONS)) problems.push(`Number "${at("number")}" is not 1 to 500`);
    if (at("usage") && !MockContract.isUsage(at("usage").toLowerCase())) problems.push(`Usage must be mock, practice or both (got "${at("usage")}")`);
    if (at("level") && !MockContract.level(at("level"))) problems.push(`Level must be 1, 2 or 3 (got "${at("level")}")`);
    if (at("topic") && !MockContract.topic(at("topic"))) problems.push(`Topic must be one of ${MockContract.TOPICS.join(", ")} (got "${at("topic")}")`);
    if (at("session") && !MockContract.SESSION.test(at("session").toUpperCase())) problems.push(`Session must look like 2025 S1 (got "${at("session")}")`);
    if (at("difficulty") && !(at("difficulty").toLowerCase() in MockContract.DIFFICULTIES)) problems.push(`Difficulty must be easy, medium or hard (got "${at("difficulty")}")`);
    if (at("kind") && !(at("kind").toLowerCase() in MockContract.KINDS)) problems.push(`Type must be fundamental or formula (got "${at("kind")}")`);
    if (at("source").length > 120) problems.push("Book is over 120 characters");
    const written = MockContract.format(at("format")) === "cr";
    if (at("format") && !MockContract.format(at("format"))) problems.push(`Format must be MC or CR (got "${at("format")}")`);
    if (written) {
      const points = Number(at("points"));
      if (!Number.isInteger(points) || points < 1 || points > MockContract.MAX_PART_POINTS) problems.push(`Points must be 1 to ${MockContract.MAX_PART_POINTS} for a written part (got "${at("points")}")`);
      for (const [c, label] of [["a", "Option_A"], ["b", "Option_B"], ["c", "Option_C"], ["correct", "Correct_Option"]] as const) {
        if (at(c)) problems.push(`${label} must be blank for a written part`);
      }
      if (!at("explanation")) problems.push("Explanation (the guideline answer) is empty");
    } else if (!MockContract.isLetter(at("correct").toUpperCase())) problems.push(`Correct_Option must be A, B or C (got "${at("correct")}")`);
    if (at("template").length > 10000) problems.push("Template is over 10000 characters");
    const limits: [Column, string, number][] = [
      ["topic", "Topic", 80],
      ["chapter", "Chapter", 200],
      ["question", "Question", 5000],
      ...(written ? [] : ([["a", "Option_A", 2000], ["b", "Option_B", 2000], ["c", "Option_C", 2000]] as [Column, string, number][])),
    ];
    for (const [c, label, max] of limits) {
      if (!at(c) && c !== "chapter") problems.push(`${label} is empty`);
      else if (at(c).length > max) problems.push(`${label} is over ${max} characters`);
    }
    if (at("vignette").length > 20000) problems.push("Vignette is over 20000 characters");
    if (at("explanation").length > 30000) problems.push("Explanation is over 30000 characters");
    for (const c of ["whyA", "whyB", "whyC"] as const) if (at(c).length > 2000) problems.push(`Why_${c.at(-1)} is over 2000 characters`);
    for (const [c, label] of [["vignette", "Vignette"], ["question", "Question"], ["explanation", "Explanation"]] as const) problems.push(...MockExhibits.problems(at(c), label));
    return problems;
  }

  /** The admin's one-question form (fields named as the sheet's columns: topic, chapter, usage, vignette, question, a, b, c, correct, explanation). */
  static parseQuestion(form: FormData): { ok: true; value: MockQuestionInput } | { ok: false; errors: string[] } {
    const at = (c: Column) => String(form.get(c) ?? "").trim();
    const problems = MockContract.questionProblems(at);
    if (problems.length) return { ok: false, errors: problems };
    return { ok: true, value: MockContract.toInput(at) };
  }

  private static toInput(at: (c: Column) => string, usage: QuestionUsage = "mock", level: CfaLevel = 1): MockQuestionInput {
    return {
      number: Number(at("number")),
      topic: MockContract.topic(at("topic")) ?? at("topic"),
      chapter: at("chapter"),
      usage: (at("usage").toLowerCase() as QuestionUsage) || usage,
      level: MockContract.level(at("level")) ?? level,
      // Trimmed: an item set is the rows whose vignette matches exactly.
      vignette: at("vignette").trim(),
      question: at("question"),
      options: [at("a"), at("b"), at("c")],
      correct: MockContract.format(at("format")) === "cr" ? null : (at("correct").toUpperCase() as OptionLetter),
      format: MockContract.format(at("format")) ?? "mc",
      points: MockContract.format(at("format")) === "cr" ? Number(at("points")) : 0,
      template: at("template"),
      explanation: at("explanation"),
      why: [at("whyA"), at("whyB"), at("whyC")],
      source: at("source"),
      session: at("session").toUpperCase(),
      difficulty: at("difficulty").toLowerCase() as QuestionTags["difficulty"],
      kind: at("kind").toLowerCase() as QuestionTags["kind"],
    };
  }

  /**
   * A CSV file, or rows copied straight out of Excel (tab-separated). Columns, in any order:
   * Topic | Question | Option_A | Option_B | Option_C | Correct_Option, and optionally Number (the order; rows without
   * one keep their place), Chapter, Usage (blank: `usage`), Level (blank: `level`), Vignette, Explanation, and
   * Why_A, Why_B, Why_C (why that option tempts, shown to a student who picked it wrongly).
   * Every bad row is reported, so the admin can fix the sheet in one go.
   */
  static parseSheet(text: string, usage: QuestionUsage = "mock", level: CfaLevel = 1): SheetResult {
    const rows = CsvText.parse(text.replace(/^﻿/, ""));
    if (rows.length < 2) return { ok: false, errors: ["The sheet needs a header row and at least one question."] };
    const [header, ...data] = rows;
    const index = new Map<Column, number>();
    header.forEach((cell, i) => {
      const key = cell.toLowerCase().replace(/\(optional\)/g, "").replace(/[^a-z]/g, "") as keyof typeof COLUMNS;
      if (key in COLUMNS && !index.has(COLUMNS[key])) index.set(COLUMNS[key], i);
    });
    const missing = REQUIRED.filter((c) => !index.has(c));
    if (missing.length) return { ok: false, errors: [`Missing column${missing.length > 1 ? "s" : ""}: ${missing.join(", ")}.`] };

    const errors: string[] = [];
    const questions: MockQuestionInput[] = [];
    const seen = new Set<number>();
    for (const [i, row] of data.entries()) {
      if (row.every((cell) => cell === "")) continue;
      const at = (c: Column) => (index.has(c) ? (row[index.get(c)!] ?? "") : "");
      const problems = MockContract.questionProblems(at);
      const number = at("number") ? Number(at("number")) : i + 1;
      if (at("number") && seen.has(number)) problems.unshift(`Number ${number} is used twice`);
      if (problems.length) {
        errors.push(`Row ${i + 2}: ${problems.join("; ")}.`);
        continue;
      }
      seen.add(number);
      questions.push({ ...MockContract.toInput(at, usage, level), number });
    }
    if (errors.length) return { ok: false, errors };
    if (questions.length === 0) return { ok: false, errors: ["The sheet has no questions."] };
    if (questions.length > MockContract.MAX_QUESTIONS) return { ok: false, errors: [`At most ${MockContract.MAX_QUESTIONS} questions per sheet.`] };
    return { ok: true, questions: questions.sort((a, b) => a.number - b.number) };
  }

  /** A student's answers from the browser; anything malformed is dropped, never trusted. */
  static parseResponses(input: unknown): MockResponse[] {
    if (!Array.isArray(input)) return [];
    const seen = new Set<string>();
    return input.slice(0, MockContract.MAX_QUESTIONS).flatMap((r): MockResponse[] => {
      if (typeof r !== "object" || r === null) return [];
      const { questionId, selected, flagged, notes, seconds, confidence, answer } = r as Record<string, unknown>;
      if (!MockContract.isUuid(questionId) || seen.has(questionId)) return [];
      seen.add(questionId);
      return [
        {
          questionId,
          selected: MockContract.isLetter(selected) ? selected : null,
          flagged: flagged === true,
          notes: typeof notes === "string" ? notes.slice(0, MockContract.MAX_NOTES) : "",
          seconds: typeof seconds === "number" && Number.isFinite(seconds) ? Math.min(86_400, Math.max(0, Math.round(seconds))) : 0,
          confidence: confidence === "sure" || confidence === "guess" ? confidence : null,
          answer: typeof answer === "string" ? answer.slice(0, MockContract.MAX_ANSWER) : "",
        },
      ];
    });
  }
}
