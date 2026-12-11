"use server";

import { refresh, revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { AdminAuth } from "@/domains/admin/server/AdminAuth";
import { CurriculumRepository } from "@/domains/curriculum/server/CurriculumRepository";
import { Curriculum } from "@/domains/curriculum/services/Curriculum";
import { EocSets } from "@/domains/curriculum/services/EocSets";
import { StudentAuth } from "@/domains/students/server/StudentAuth";
import { StudyDays } from "@/domains/students/services/StudyDays";
import { WhatsAppOutbox } from "@/domains/whatsapp/server/WhatsAppOutbox";

import { MockSession } from "../server/MockSession";
import { MockContract } from "../services/MockContract";
import { MockGrader } from "../services/MockGrader";
import { MockNotebook } from "../services/MockNotebook";

export type MockActionState = { ok: boolean; message: string; errors?: string[] } | null;

// --- Students: every action reads the student from their own session, never the form ---

async function student() {
  const s = await StudentAuth.current();
  if (!s) redirect("/student");
  return s;
}

/** Starts the mock (or reopens the student's open attempt at it) on its own page, so a refresh keeps the exam. */
export async function startMock(form: FormData): Promise<void> {
  const { id: clientId } = await student();
  const mockId = String(form.get("mockId"));
  const attemptId = MockContract.isUuid(mockId) ? await MockSession.repo().start(clientId, mockId) : null;
  redirect(attemptId ? `/student/mocks/${attemptId}` : "/student");
}

/**
 * A new attempt at only what went wrong in one of the student's closed attempts (incorrect, unanswered or
 * flagged), timed at the mock's pace. Picked here from the stored answers, never from the browser.
 */
export async function retakeMistakes(form: FormData): Promise<void> {
  const { id: clientId } = await student();
  const from = String(form.get("attemptId"));
  const repo = MockSession.repo();
  const attempt = MockContract.isUuid(from) ? await repo.attempt(from, clientId) : null;
  if (attempt?.status !== "completed") redirect(attempt ? `/student/mocks/${attempt.id}` : "/student");
  const [{ all }, responses, mock] = await Promise.all([MockSession.questions(repo, attempt), repo.responses(attempt.id), repo.byId(attempt.mockId)]);
  const questionIds = MockGrader.mistakes(all, responses);
  const attemptId = mock && questionIds.length ? await repo.start(clientId, mock.id, { questionIds, minutes: MockContract.retakeMinutes(mock, questionIds.length) }) : null;
  revalidatePath("/student");
  redirect(attemptId ? `/student/mocks/${attemptId}` : `/student/mocks/${attempt.id}`);
}

/**
 * "10 more from my weakest topic": fresh practice questions (none they've met) from the bank, trying their
 * weakest topics in turn until one has some. Starts it at once.
 */
export async function drillWeakestTopic(): Promise<void> {
  const { id: clientId } = await student();
  const repo = MockSession.repo();
  for (const t of (await repo.weakTopics(clientId)).slice(0, 5)) {
    const exam = { title: `Drill: ${t.topic}`, mockType: "topic" as const, source: "Weakest topic", level: t.level, durationMinutes: MockContract.minutes(MockContract.DRILL_SIZE, "topic", t.level) };
    const id = await repo.drill(clientId, exam, { quotas: [{ topic: t.topic, count: MockContract.DRILL_SIZE }], ids: [], avoid: [clientId] });
    if (id) redirect(`/student/mocks/${await repo.start(clientId, id)}`);
  }
  redirect("/student/mocks/notebook?notice=no-drill");
}

/** A topic test for a study-plan topic: new questions on the bank topic it's about, at the student's level. */
export async function practisePlanTopic(form: FormData): Promise<void> {
  const me = await student();
  const repo = MockSession.repo();
  const levels = await repo.topicLevels();
  const topic = StudyDays.match(String(form.get("topic") ?? "").slice(0, 200), [...new Set(levels.map((l) => l.topic))]);
  if (!topic) redirect("/student?tab=plan");
  // Level II only for a Level II student whose bank has that topic at Level II.
  const level = me.courses.some((c) => /level ii\b/i.test(c)) && levels.some((l) => l.topic === topic && l.level === 2) ? 2 : 1;
  const exam = { title: `Topic test: ${topic}`, mockType: "topic" as const, source: "Study plan", level, durationMinutes: MockContract.minutes(MockContract.DRILL_SIZE, "topic", level) } as const;
  const id = await repo.drill(me.id, exam, { quotas: [{ topic, count: MockContract.DRILL_SIZE }], ids: [], avoid: [me.id] });
  redirect(id ? `/student/mocks/${await repo.start(me.id, id)}` : "/student/mocks/notebook?notice=no-drill");
}

/**
 * A set the student builds from the bank: a topic (or all), how many, and the bank's filters. Only with a live
 * "builder" grant; practice questions only (mock-only ones stay for mocks) and none they've met.
 */
export async function buildOwnSet(form: FormData): Promise<void> {
  const me = await student();
  const repo = MockSession.repo();
  if (!(await repo.hasProduct(me.id, "builder"))) redirect("/student?tab=drill");
  const levels = await repo.topicLevels();
  // Level II only for a Level II student, as a study-plan topic test.
  const level: 1 | 2 = me.courses.some((c) => /level ii\b/i.test(c)) && levels.some((l) => l.level === 2) ? 2 : 1;
  const asked = String(form.get("topic") ?? "").trim().toLowerCase();
  const topics = [...new Set(levels.filter((l) => l.level === level && (!asked || l.topic.toLowerCase() === asked)).map((l) => l.topic))];
  const count = Math.min(MockContract.BUILD_MAX, Math.max(1, Math.floor(Number(form.get("count")) || MockContract.DRILL_SIZE)));
  if (!topics.length) redirect("/student/mocks/notebook?notice=no-drill");
  const filter = MockContract.parseFilter((k) => String(form.get(k) ?? ""));
  // All topics: the count spread across them, the first ones taking any remainder.
  const quotas = topics.map((topic, i) => ({ topic, count: Math.floor(count / topics.length) + (i < count % topics.length ? 1 : 0) })).filter((q) => q.count > 0);
  const exam = { title: `My set: ${asked ? topics[0] : "all topics"}`, mockType: "topic" as const, source: "Own set", level, durationMinutes: MockContract.minutes(count, "topic", level) };
  const id = await repo.drill(me.id, exam, { quotas, ids: [], avoid: [me.id], ...filter });
  redirect(id ? `/student/mocks/${await repo.start(me.id, id)}` : "/student/mocks/notebook?notice=no-drill");
}

/** A practice run of the notebook's newest questions (`MockNotebook.practice`), timed at the CFA pace. */
export async function practiceNotebook(): Promise<void> {
  const { id: clientId } = await student();
  const repo = MockSession.repo();
  const book = MockNotebook.practice(MockNotebook.build(await repo.notebookRows(clientId)));
  const level = book.filter((e) => e.level === 2).length > book.length / 2 ? 2 : 1;
  const minutes = Math.min(600, Math.ceil(book.reduce((n, e) => n + MockContract.MINUTES_PER_QUESTION[e.level], 0)));
  const exam = { title: `Mistakes notebook: ${book.length} question${book.length === 1 ? "" : "s"}`, mockType: "topic" as const, source: "Mistakes notebook", level, durationMinutes: Math.max(1, minutes) } as const;
  const id = book.length ? await repo.drill(clientId, exam, book.map((e) => e.id)) : null;
  redirect(id ? `/student/mocks/${await repo.start(clientId, id)}` : "/student/mocks/notebook");
}

// The open exam's save, pause, resume, submit and next session live in MockPlayerApi (a Route Handler): they must survive a deploy.

/** Revision notes, editable on the results page. */
export async function saveMockNote(attemptId: string, questionId: string, notes: string): Promise<{ ok: boolean }> {
  const { id: clientId } = await student();
  if (!MockContract.isUuid(attemptId) || !MockContract.isUuid(questionId) || typeof notes !== "string") return { ok: false };
  return { ok: await MockSession.repo().saveNote(attemptId, clientId, questionId, notes.slice(0, MockContract.MAX_NOTES)) };
}

// --- Admin: assessments ---

/** Create (no id) or update the assessment's details. A new one is an empty draft; its questions come from the bank. */
export async function saveMock(_prev: MockActionState, form: FormData): Promise<MockActionState> {
  await AdminAuth.require(AdminAuth.WITH_QA);
  const id = String(form.get("id") ?? "");
  const parsed = MockContract.parseExam(form);
  if (!parsed.ok) return { ok: false, message: parsed.error };
  const repo = MockSession.repo();
  if (!id) redirect(`/admin/mocks/${await repo.create(parsed.value)}`);
  if (!MockContract.isUuid(id)) return { ok: false, message: "Unknown mock." };
  await repo.update(id, parsed.value);
  refresh();
  return { ok: true, message: "Saved." };
}

/** A new draft, details and questions together, from the Design a mock page; opens it for the preview. */
export async function designMock(_prev: MockActionState, form: FormData): Promise<MockActionState> {
  await AdminAuth.require(AdminAuth.WITH_QA);
  const exam = MockContract.parseExam(form, "mockSource");
  if (!exam.ok) return { ok: false, message: exam.error };
  const pick = MockContract.parsePool(form);
  if (!pick.ok) return { ok: false, message: pick.error };
  const id = await MockSession.repo().buildFromBank(exam.value, pick.value);
  if (!id) return { ok: false, message: "No bank questions match those books and ticks." };
  redirect(`/admin/mocks/${id}`);
}

/** Adds to an assessment from the bank: ticked questions and random ones by topic. */
export async function addMockQuestions(_prev: MockActionState, form: FormData): Promise<MockActionState> {
  await AdminAuth.require(AdminAuth.WITH_QA);
  const id = String(form.get("id"));
  const repo = MockSession.repo();
  const mock = MockContract.isUuid(id) ? await repo.byId(id) : null;
  if (!mock) return { ok: false, message: "Unknown mock." };
  if (mock.attempted) return { ok: false, message: "Students have started this mock, so its questions are fixed." };
  const pick = MockContract.parsePool(form);
  if (!pick.ok) return { ok: false, message: pick.error };
  const added = await repo.addFromBank(mock, pick.value);
  if (!added) return { ok: false, message: "No bank questions match those topics and ticks." };
  revalidatePath("/student");
  redirect(`/admin/mocks/${id}`);
}

export async function removeMockQuestion(form: FormData): Promise<void> {
  await AdminAuth.require(AdminAuth.WITH_QA);
  const id = String(form.get("id"));
  const questionId = String(form.get("questionId"));
  if (MockContract.isUuid(id) && MockContract.isUuid(questionId)) await MockSession.repo().removeItem(id, questionId);
  revalidatePath("/student");
  refresh();
}

export async function moveMockQuestion(form: FormData): Promise<void> {
  await AdminAuth.require(AdminAuth.WITH_QA);
  const id = String(form.get("id"));
  const questionId = String(form.get("questionId"));
  if (MockContract.isUuid(id) && MockContract.isUuid(questionId)) await MockSession.repo().moveItem(id, questionId, form.get("direction") === "up" ? "up" : "down");
  refresh();
}

// --- Admin: the question bank ---

/** The question sheet: a .csv file, or rows pasted from Excel. Adds to the bank; nothing joins an assessment until it's picked. */
export async function uploadBankQuestions(_prev: MockActionState, form: FormData): Promise<MockActionState> {
  await AdminAuth.require(AdminAuth.WITH_QA);
  const file = form.get("file");
  const text = file instanceof File && file.size > 0 ? await file.text() : String(form.get("paste") ?? "");
  if (!text.trim()) return { ok: false, message: "Choose a .csv file or paste the rows from Excel." };
  const usage = form.get("usage");
  const level = Number(form.get("level"));
  const sheet = MockContract.parseSheet(text, MockContract.isUsage(usage) ? usage : "mock", MockContract.isLevel(level) ? level : 1);
  if (!sheet.ok) return { ok: false, message: "Nothing was saved. Fix these rows and upload again:", errors: sheet.errors };
  // Practice cases must name their reading exactly, or they'd never reach a reading's Practice (099).
  if (level === 2 || level === 3) {
    const syllabusId = Curriculum.CURRENT[level];
    const curriculum = await CurriculumRepository.fromEnv()?.load(syllabusId);
    const unplaced = curriculum ? EocSets.unplaced(sheet.questions, curriculum.readings.map((r) => r.title), syllabusId) : [];
    if (unplaced.length) return { ok: false, message: "Nothing was saved. Use the reading's exact title as the chapter:", errors: unplaced };
  }
  const { added, skipped } = await MockSession.repo().importQuestions(sheet.questions);
  refresh();
  return { ok: true, message: `Added ${added} question${added === 1 ? "" : "s"}.${skipped ? ` ${skipped} already in the bank, skipped.` : ""}` };
}

/** Adds or edits one bank question (the way in for exhibit-heavy questions, or a typo). */
export async function saveBankQuestion(_prev: MockActionState, form: FormData): Promise<MockActionState> {
  await AdminAuth.require(AdminAuth.WITH_QA);
  const questionId = String(form.get("questionId") ?? "");
  if (questionId && !MockContract.isUuid(questionId)) return { ok: false, message: "Unknown question." };
  const parsed = MockContract.parseQuestion(form);
  if (!parsed.ok) return { ok: false, message: "Nothing was saved. Fix these and save again:", errors: parsed.errors };
  const saved = await MockSession.repo().saveQuestion(questionId || null, parsed.value);
  if (saved === "locked") return { ok: false, message: "Students have started a mock with this question, so only its chapter, use, level, explanation and why notes can change. Use Copy to make an edited version." };
  if (saved === "duplicate") return { ok: false, message: "The bank already has this question. Change the wording, options or answer." };
  revalidatePath("/student");
  // Back to the search the question was found from.
  const back = String(form.get("back") ?? "");
  redirect(back.startsWith("/admin/mocks/bank?") ? back : "/admin/mocks/bank");
}

export async function deleteBankQuestion(form: FormData): Promise<void> {
  await AdminAuth.require();
  const questionId = String(form.get("questionId"));
  const deleted = MockContract.isUuid(questionId) && (await MockSession.repo().deleteQuestion(questionId));
  redirect(deleted ? "/admin/mocks/bank" : "/admin/mocks/bank?notice=used");
}

/** The bank's bulk bar: retire, restore, or set the ticked questions' chapter or where they may be used. */
export async function updateBankQuestions(form: FormData): Promise<void> {
  await AdminAuth.require(AdminAuth.WITH_QA);
  const ids = form.getAll("q").map(String).filter(MockContract.isUuid);
  const op = form.get("op");
  const repo = MockSession.repo();
  if (ids.length && (op === "retire" || op === "restore")) await repo.setRetired(ids, op === "retire");
  else if (ids.length && op === "chapter") await repo.setTag(ids, "chapter", String(form.get("chapter") ?? "").trim().slice(0, 200));
  else if (ids.length && op === "tags") {
    // A tag box left blank changes nothing; "none" clears it.
    const raw = (k: string) => String(form.get(`set_${k}`) ?? "");
    const f = MockContract.parseFilter(raw);
    for (const k of ["source", "session", "difficulty", "kind"] as const) {
      if (raw(k) === "none") await repo.setTag(ids, k, "");
      else if (f[k]) await repo.setTag(ids, k, f[k]);
    }
  }
  else if (ids.length && MockContract.isUsage(op)) await repo.setUsage(ids, op);
  refresh();
}

/** Who can see and start the mock. Students already part-way through keep their attempt. */
export async function setMockAccess(_prev: MockActionState, form: FormData): Promise<MockActionState> {
  await AdminAuth.require();
  const id = String(form.get("id"));
  if (!MockContract.isUuid(id)) return { ok: false, message: "Unknown mock." };
  const access = MockContract.parseAccess(form);
  if (!access.ok) return { ok: false, message: access.error };
  const repo = MockSession.repo();
  const before = access.value.audience === "clients" ? await repo.grantees(id) : null;
  await repo.setAccess(id, access.value);
  // Students newly picked hear about it on WhatsApp, once the mock is published.
  const exam = before ? await repo.byId(id) : null;
  if (before && exam?.published) {
    await WhatsAppOutbox.fromEnv()?.mockGiven(access.value.clients.filter((c) => !before.has(c)), exam.title, null, `${id}:${Date.now()}`);
  }
  revalidatePath("/student");
  refresh();
  return { ok: true, message: "Saved." };
}

/** A client's access to a product or one mock, from their client page. */
export async function addAccessGrant(_prev: MockActionState, form: FormData): Promise<MockActionState> {
  await AdminAuth.require();
  const clientId = String(form.get("clientId"));
  if (!MockContract.isUuid(clientId)) return { ok: false, message: "Unknown client." };
  const grant = MockContract.parseGrant(form);
  if (!grant.ok) return { ok: false, message: grant.error };
  const repo = MockSession.repo();
  await repo.addGrant(clientId, grant.value);
  // The student hears about it on WhatsApp (a single mock only once it is published).
  const { product, mockId, startsAt } = grant.value;
  const exam = mockId ? await repo.byId(mockId) : null;
  const what = product ? MockContract.PRODUCT_NAMES[product] : exam?.published ? exam.title : null;
  if (what) await WhatsAppOutbox.fromEnv()?.mockGiven([clientId], what, startsAt, `${product ?? mockId}:${Date.now()}`);
  revalidatePath("/student");
  refresh();
  return { ok: true, message: "Granted." };
}

export async function endAccessGrant(form: FormData): Promise<void> {
  await AdminAuth.require();
  const clientId = String(form.get("clientId"));
  const grantId = String(form.get("grantId"));
  if (MockContract.isUuid(clientId) && MockContract.isUuid(grantId)) await MockSession.repo().endGrant(clientId, grantId);
  revalidatePath("/student");
  refresh();
}

export async function setMockPublished(form: FormData): Promise<void> {
  await AdminAuth.require();
  const id = String(form.get("id"));
  if (MockContract.isUuid(id)) await MockSession.repo().setPublished(id, form.get("on") === "1");
  revalidatePath("/student");
  refresh();
}

export async function deleteMock(form: FormData): Promise<void> {
  await AdminAuth.require();
  const id = String(form.get("id"));
  if (MockContract.isUuid(id) && !(await MockSession.repo().remove(id, form.get("withAttempts") === "1"))) redirect(`/admin/mocks/${id}?notice=attempted`);
  revalidatePath("/student");
  redirect("/admin/mocks");
}

/** Cancels a student's in-progress attempt: it and its answers are deleted. */
export async function cancelMockAttempt(form: FormData): Promise<void> {
  await AdminAuth.requireOwner();
  const id = String(form.get("attemptId"));
  if (MockContract.isUuid(id)) await MockSession.repo().cancelAttempt(id);
  revalidatePath("/student");
  refresh();
}

/** Clears finished attempts from the activity badge: one (`attemptId`) or all. */
export async function markMockAttemptsSeen(form: FormData): Promise<void> {
  await AdminAuth.requireOwner();
  const id = String(form.get("attemptId") ?? "");
  await MockSession.repo().markSeen(MockContract.isUuid(id) ? [id] : null);
  refresh();
}
