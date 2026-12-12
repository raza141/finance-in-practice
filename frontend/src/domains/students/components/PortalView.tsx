
import { StatementRepository } from "@/domains/accounting/server/StatementRepository";
import { Megaphone } from "lucide-react";
import { Suspense } from "react";

import { siteConfig } from "@/core/config/site";
import { StudyHomeRows } from "@/domains/accountability/components/StudyHomeRows";
import { NotebookDueRow } from "@/domains/mocks/components/NotebookDueRow";
import { ContinueRow } from "@/domains/students/components/ContinueRow";
import { StudyDetails, StudyPanel } from "@/domains/accountability/components/StudyPanel";
import { AccountabilityRepository } from "@/domains/accountability/server/AccountabilityRepository";
import { StudyGoalContract } from "@/domains/accountability/services/StudyGoalContract";
import { StudyProgress } from "@/domains/accountability/services/StudyProgress";
import type { LogEntry } from "@/domains/accountability/types";
import { CalComClient, type CalBookingDetail } from "@/domains/booking/server/CalComClient";
import {
  ClassFeedSidebar,
  ClassTopics,
  ClassNewRow,
  ClassTodoRows,
  LatestMockRow,
  ProgressPanel,
  type FeedResult,
} from "@/domains/classroom/components/ClassroomViews";
import { ClassroomSync } from "@/domains/classroom/server/ClassroomSync";
import { AgreementRepository } from "@/domains/invoices/server/AgreementRepository";
import { ClientRepository } from "@/domains/invoices/server/ClientRepository";
import { InvoiceRepository } from "@/domains/invoices/server/InvoiceRepository";
import { PackageCard } from "@/domains/packages/components/PackageCard";
import { PackageRepository } from "@/domains/packages/server/PackageRepository";
import { BuildOwnSet, MockLobby, TopicDrill } from "@/domains/mocks/components/MockLobby";
import { MockRepository } from "@/domains/mocks/server/MockRepository";
import { StudyTimer } from "@/domains/accountability/components/StudyTimer";
import { SyllabusPanel } from "@/domains/curriculum/components/SyllabusPanel";
import { CurriculumRepository } from "@/domains/curriculum/server/CurriculumRepository";
import { LosProgressRepository } from "@/domains/curriculum/server/LosProgressRepository";
import { Curriculum } from "@/domains/curriculum/services/Curriculum";
import { StudyTimerClock } from "@/domains/accountability/services/StudyTimerClock";
import { MockProgress } from "@/domains/mocks/services/MockProgress";
import { PracticeProgress } from "@/domains/mocks/services/PracticeProgress";

import { ClassroomRepository } from "../server/ClassroomRepository";
import { TermsRepository } from "@/domains/settings/server/TermsRepository";

import { acceptTerms } from "../actions/account";
import { HourRequestRepository } from "../server/HourRequestRepository";
import { SessionLogRepository } from "../server/SessionLogRepository";
import { SessionRequestRepository } from "@/domains/students/server/SessionRequestRepository";
import { StudentRepository } from "../server/StudentRepository";
import { StudyPlanRepository } from "../server/StudyPlanRepository";
import { StudentAccount } from "../services/StudentAccount";
import { StudentSessions } from "../services/StudentSessions";
import { StudyDays } from "../services/StudyDays";
import type { DayLog, Student, StudentAccountView, StudyPlanItem } from "../types";
import { CourseMoveRepository } from "../server/CourseMoveRepository";
import { NextSteps } from "../services/NextSteps";
import { AccountPanel, AccountSummaryRow } from "./AccountPanel";
import { AddCoursePanel, NextStepPanel } from "./NextStepPanel";
import { BUTTON } from "./buttons";
import { ClassroomPanel } from "./ClassroomPanel";
import { PortalOverview } from "./PortalOverview";
import { SidePanel } from "./SidePanel";
import { CardSkeleton } from "./PortalSkeleton";
import { StudentPortal } from "./StudentPortal";
import { StudyPlanTimeline } from "./StudyPlanTimeline";

/** Each source fails on its own: a Cal.com or database hiccup never takes the whole portal down. */
export async function safely<T>(label: string, load: () => Promise<T>): Promise<T | null> {
  try {
    return await load();
  } catch (error) {
    console.error(`student: could not load ${label}`, error);
    return null;
  }
}

/** The study log by day for the calendar, newest entries last. */
function dayLogs(entries: readonly LogEntry[]): Record<string, DayLog> {
  const out: Record<string, DayLog> = {};
  for (const e of entries.toReversed()) {
    const d = (out[e.date] ??= { minutes: [], correct: 0, attempted: 0, confidence: [], modules: [], errors: [] });
    d.minutes.push([StudyGoalContract.KIND_LABEL[e.kind] ?? e.kind, e.minutes]);
    if (e.attempted !== null && e.correct !== null) {
      d.attempted += e.attempted;
      d.correct += e.correct;
    }
    if (e.confidence !== null) d.confidence.push(e.confidence);
    for (const m of [e.topic, ...(e.mockScores ?? []).map((s) => s.topic)]) if (m && !d.modules.includes(m)) d.modules.push(m);
    if (e.errorNote) d.errors.push(e.errorNote);
  }
  return out;
}

/** The accountability loop (077); null: no open CFA course and no goal yet (FRM and other students aren't offered a CFA plan). */
async function studyData(student: Student) {
  const repo = AccountabilityRepository.fromEnv();
  if (!repo || student.courses.length === 0) return null;
  const [all, [facts], log] = await Promise.all([repo.options(student.id), repo.facts(student.id), repo.recentLog(student.id)]);
  const joinedLevel = student.courses.some((c) => StudyGoalContract.isSelfStudy(c));
  if (!facts && !joinedLevel && all.every((o) => StudyGoalContract.isSelfStudy(o.course))) return null;
  // The level they joined for first, so a Level III student's form starts on Level III.
  const options = all.toSorted((a, b) => Number(student.courses.includes(b.course)) - Number(student.courses.includes(a.course)));
  const entries = facts?.goal.live ? await repo.courseLog(student.id, facts.goal.course) : [];
  return { options, log, entries, progress: facts?.goal.live ? StudyProgress.of(facts) : null };
}

/**
 * The syllabus of the student's level and their marks: the goal's level, else their first Level II or III course.
 * Null: no Level II or III course or goal, or that syllabus isn't uploaded yet. The LOS text reaches the page from
 * the server only, never a static chunk.
 */
async function syllabusData(student: Student, study: Awaited<ReturnType<typeof studyData>>) {
  const hasSyllabus = (level: number | undefined): level is 2 | 3 => level === 2 || level === 3;
  const goalLevel = study?.progress?.goal.level;
  const level = hasSyllabus(goalLevel) ? goalLevel : study?.options.find((o) => hasSyllabus(o.level) && student.courses.includes(o.course))?.level;
  if (!hasSyllabus(level)) return null;
  const progress = LosProgressRepository.fromEnv();
  const syllabi = CurriculumRepository.fromEnv();
  const [curriculum, marks, eocTotals, notes, practice] = await Promise.all([
    syllabi?.load(Curriculum.CURRENT[level]),
    progress?.marks(student.id),
    progress?.eocTotals(student.id),
    syllabi?.notedReadings(Curriculum.CURRENT[level]),
    MockRepository.fromEnv()?.eocSummary(student.id, Curriculum.CURRENT[level]),
  ]);
  return curriculum ? { curriculum, marks: marks ?? [], eocTotals: eocTotals ?? {}, noted: notes ?? [], practice: practice ?? {} } : null;
}

async function portalData(student: Student) {
  const classrooms = ClassroomRepository.fromEnv();
  const invoices = InvoiceRepository.fromEnv();
  const [
    courses,
    booked,
    plan,
    classes,
    own,
    entries,
    documents,
    client,
    agreements,
    log,
    requests,
    termsAccepted,
    offers,
    pkg,
    packages,
    mocks,
    attempts,
    marks,
    chapterMarks,
    exam,
    bank,
    builder,
    moves,
    study,
  ] = await Promise.all([
    safely("courses", async () => (await StudentRepository.fromEnv()?.bookableCourses(student)) ?? student.courses),
    safely("sessions", async (): Promise<CalBookingDetail[]> => {
      const [booked, waiting] = await Promise.all([
        CalComClient.fromEnv(process.env, siteConfig.studentBooking.eventSlug)?.bookingsFor(student.email) ?? [],
        SessionRequestRepository.fromEnv()?.waiting(student.id) ?? [],
      ]);
      return SessionRequestRepository.merge(booked, waiting);
    }),
    safely("study plan", async (): Promise<StudyPlanItem[]> => (await StudyPlanRepository.fromEnv()?.forClient(student.id)) ?? []),
    safely("classrooms", async () => (await classrooms?.forClient(student.id, student.courses)) ?? []),
    safely("private classrooms", async () => (await classrooms?.privateFor(student.id)) ?? []),
    // Billing reads only this student's own client id, from their session.
    safely("account", async () => (invoices ? StatementRepository.entries(student.id) : null)),
    safely("documents", async () => (invoices ? invoices.forClient(student.id) : null)),
    safely("plan", async () => (await ClientRepository.fromEnv()?.byId(student.id)) ?? null),
    safely("agreements", async () => (await AgreementRepository.fromEnv()?.forClient(student.id)) ?? []),
    safely("session log", async () => (await SessionLogRepository.fromEnv()?.forClient(student.id)) ?? []),
    safely("hour requests", async () => (await HourRequestRepository.fromEnv()?.forClient(student.id)) ?? []),
    safely("terms", async () => (await TermsRepository.fromEnv()?.acceptedCurrent(student.id)) ?? true),
    safely("open quotes", async () => (invoices ? invoices.openQuotes(student.id) : [])),
    safely("package", async () => (await PackageRepository.fromEnv()?.ofClient(student.id)) ?? null),
    safely("packages", async () => (await PackageRepository.fromEnv()?.active()) ?? []),
    safely("mock exams", async () => (await MockRepository.fromEnv()?.published(student.id)) ?? []),
    safely("mock attempts", async () => (await MockRepository.fromEnv()?.history(student.id, false)) ?? []),
    safely("mock marks", async () => (await MockRepository.fromEnv()?.topicMarks(student.id)) ?? []),
    safely("chapter marks", async () => (await MockRepository.fromEnv()?.chapterMarks(student.id)) ?? []),
    safely("next exam", async () => (await StudyPlanRepository.fromEnv()?.nextExam(student.id)) ?? null),
    safely("bank topics", async () => [...new Set(((await MockRepository.fromEnv()?.topicLevels()) ?? []).map((t) => t.topic))]),
    safely("set builder", async () => (await MockRepository.fromEnv()?.builderOptions(student.id)) ?? null),
    safely("next steps", async () => (await CourseMoveRepository.fromEnv()?.input(student)) ?? null),
    safely("accountability", () => studyData(student)),
  ]);
  // The owner's corrections (real length, didn't happen) apply everywhere: past sessions and the account.
  const bookings = booked && StudentSessions.applyLog(booked, log ?? []);
  // No ledger: the money can't be shown, so no account (rather than "all paid").
  const account: StudentAccountView | null = entries
    ? StudentAccount.build({
        entries,
        documents,
        bookings,
        agreements: agreements ?? [],
        requests: requests ?? [],
        manual: (log ?? []).flatMap((l) => (l.onDate ? [{ date: l.onDate, minutes: l.minutes }] : [])),
        // The public booking link's event (NEXT_PUBLIC_CAL_LINK = user/slug) is the free diagnostic.
        freeSlug: process.env.NEXT_PUBLIC_CAL_LINK?.split("/")[1]?.trim(),
        plan: client?.planUnit && client.planFeeMinor ? { unit: client.planUnit, feeMinor: client.planFeeMinor, currency: client.planCurrency } : null,
      })
    : null;
  return {
    courses: courses ?? student.courses,
    sessions: bookings && StudentSessions.upcoming(bookings),
    past: bookings ? StudentSessions.past(bookings) : [],
    addresses: bookings ? StudentSessions.addresses(bookings) : [],
    plan,
    exam: exam ?? null,
    bankTopics: bank ?? [],
    classes: classes ?? [],
    own: own ?? [],
    account,
    // Unknown (database hiccup): don't nag.
    termsAccepted: termsAccepted ?? true,
    offers: offers ?? [],
    // Unknown (database hiccup): no card rather than a wrong one.
    pkg: pkg && { ...pkg, packages: packages ?? [] },
    mocks,
    attempts,
    builder: builder ?? null,
    // Unknown (database hiccup), or no CFA course with a bank: no loop.
    study: study ?? null,
    // Unknown (database hiccup): no next-step card and no "Add a course" page.
    moves,
    // Unknown (database hiccup): no card and no tab rather than an empty record.
    progress: marks && MockProgress.build(marks),
    // Unknown (database hiccup) or no practice set yet: no practice section.
    practice: chapterMarks && PracticeProgress.build(chapterMarks),
  };
}

/** The signed-in student's portal; `readOnly`: an admin viewing it as them (nothing can be booked, changed or marked seen). */
export async function Portal({ student, readOnly = false }: { student: Student; readOnly?: boolean }) {
  const {
    courses,
    sessions,
    past,
    addresses,
    plan,
    exam,
    bankTopics,
    classes,
    own,
    account,
    termsAccepted,
    offers,
    pkg,
    mocks,
    attempts,
    progress,
    practice,
    builder,
    moves,
    study,
  } = await portalData(student);
  const hasClassroom = classes.length + own.length > 0;
  const syllabus = await safely("syllabus", () => syllabusData(student, study));
  // The study timer: students with a live goal only, never in view-as (nothing can be logged there).
  const goal = study?.progress?.goal;
  const timer =
    !readOnly && study?.progress && goal ? (
      <StudyTimer
        storageKey={`fip-study-timer:${student.id}`}
        loggedToday={study.log.filter((e) => e.date === study.progress!.today).reduce((n, e) => n + e.minutes, 0)}
        defaultTarget={StudyTimerClock.defaultTarget(study.progress.plan.todayHours, goal.hoursPerDay)}
        today={study.progress.today}
        startedOn={goal.startedOn}
        modules={StudyGoalContract.modules(goal.level)}
      />
    ) : null;
  // Marks change only with a live goal at the syllabus's level (the server checks the same), never in view-as.
  const canMark = !readOnly && !!goal && goal.live && goal.level === syllabus?.curriculum.level;
  const syllabusPage = syllabus && (
    <SyllabusPanel
      data={syllabus.curriculum.data}
      marks={syllabus.marks}
      eocTotals={syllabus.eocTotals}
      noted={syllabus.noted}
      practice={syllabus.practice}
      minutes={syllabus.curriculum.rollup(study?.entries ?? [])}
      canMark={canMark}
      timer={
        canMark && study?.progress
          ? { storageKey: `fip-study-timer:${student.id}`, target: StudyTimerClock.defaultTarget(study.progress.plan.todayHours, study.progress.goal.hoursPerDay) }
          : null
      }
    />
  );
  // Only approved course classes and the student's own: the same ones they can open.
  const links = [...classes.flatMap((c) => (c.url ? [{ title: c.title, url: c.url }] : [])), ...own.map((c) => ({ title: c.title, url: c.url }))];
  const synced = links.length > 0 && (await safely("classroom connection", () => ClassroomSync.isConnected())) === true;
  // Started now, awaited inside Suspense: Google's answer streams in and never holds up the page.
  const feed: Promise<FeedResult> = synced
    ? ClassroomSync.forStudent(student.id, links).then(
        (f): FeedResult => (f ? { status: "ok", feed: f } : { status: "off" }),
        (error): FeedResult => (console.error("student: could not load the class feed", error), { status: "error" }),
      )
    : Promise.resolve({ status: "off" });
  const loading = (label: string) => <CardSkeleton label={label} />;
  const today = StudyDays.today();
  const hasMocks = mocks === null || attempts === null || mocks.length + attempts.length > 0;

  const notices = (
    <>
      {moves && <NextStepPanel student={student} steps={NextSteps.steps(moves)} results={[...moves.results]} readOnly={readOnly} />}
      {!termsAccepted && (
        <section role="status" className="flex flex-wrap items-center justify-between gap-4 rounded-3xl border border-gold/40 bg-surface-raised p-5 text-sm">
          <p className="text-ink">
            Please review our{" "}
            <a href="/terms" target="_blank" rel="noreferrer" className="text-quant underline-offset-2 underline decoration-ink/30 hover:decoration-current">
              terms and conditions
            </a>{" "}
            and accept them to keep booking.
          </p>
          {!readOnly && (
            <form action={acceptTerms}>
              <button type="submit" className={`${BUTTON} h-10 text-sm`}>
                I accept the terms
              </button>
            </form>
          )}
        </section>
      )}
    </>
  );

  return (
    <StudentPortal
      readOnly={readOnly}
      me={{ name: student.name, email: student.email }}
      notices={notices}
      // In the Me menu under Hours & payments, not above every tab.
      pkg={pkg && <PackageCard current={pkg.current} requested={pkg.requested} requestedAt={pkg.requestedAt} packages={pkg.packages} readOnly={readOnly} />}
      badges={{
        sessions: (sessions ?? []).filter((s) => s.status === "pending").length,
        plan: (plan ?? []).filter((p) => StudyDays.overdue(p, today)).length,
      }}
      name={student.name.split(" ")[0]}
      courses={courses}
      lengths={siteConfig.studentBooking.lengths}
      sessions={sessions}
      past={past}
      addresses={addresses}
      plan={
        <div className="grid min-w-0 grid-cols-1 gap-6">
          {study && (
            <StudyPanel
              progress={study.progress}
              options={study.options}
              log={study.log}
              entries={study.entries}
              planItems={plan}
              today={today}
              showCountdown={exam === null}
              canPractise={hasMocks}
              readOnly={readOnly}
              timer={timer}
            />
          )}
          <StudyPlanTimeline
            items={plan}
            programmes={student.courses}
            exam={exam}
            goalExam={study?.progress?.goal.examOn ? { course: study.progress.goal.course, date: study.progress.goal.examOn } : null}
            sessions={[...past, ...(sessions ?? [])]}
            attempts={attempts ?? []}
            bankTopics={bankTopics}
            openMocks={(mocks ?? []).map((m) => m.id)}
            readOnly={readOnly}
            details={study?.progress && <StudyDetails progress={study.progress} />}
            streak={study?.progress?.streak.current}
            logs={study ? dayLogs(study.entries) : undefined}
          />
        </div>
      }
      syllabus={syllabusPage}
      hasNotes={(syllabus?.noted.length ?? 0) > 0}
      mocks={hasMocks ? <MockLobby mocks={mocks} history={attempts} readOnly={readOnly} /> : null}
      progress={(progress && progress.mocks.length > 0) || practice ? <ProgressPanel progress={progress} practice={practice} /> : null}
      drill={
        attempts?.some((a) => a.status === "completed") || builder ? (
          <>
            {attempts?.some((a) => a.status === "completed") && <TopicDrill readOnly={readOnly} />}
            {builder && <BuildOwnSet options={builder} readOnly={readOnly} />}
          </>
        ) : null
      }
      addCourse={
        moves && (
          <AddCoursePanel
            addable={NextSteps.addable(moves)}
            waiting={moves.pending.filter((p) => !p.retake && !moves.enrolled.includes(p.course))}
            readOnly={readOnly}
          />
        )
      }
      account={<AccountPanel account={account} offers={offers} readOnly={readOnly} />}
      overview={
        <PortalOverview
          name={student.name.split(" ")[0]}
          sessions={sessions}
          plan={plan}
          // No batch: count down to the exam date in their study goal.
          exam={
            exam ??
            (study?.progress?.goal.examOn
              ? { course: study.progress.goal.course, date: study.progress.goal.examOn, hideCountdown: study.progress.goal.hideCountdown }
              : null)
          }
          studyRows={study && (
            <>
              <ContinueRow />
              <Suspense fallback={null}>
                <NotebookDueRow clientId={student.id} />
              </Suspense>
              <StudyHomeRows progress={study.progress} />
            </>
          )}
          timer={timer}
          accountRow={<AccountSummaryRow account={account} />}
          mockRow={progress && (progress.mocks.length > 0 || (mocks?.length ?? 0) > 0) ? <LatestMockRow progress={progress} /> : null}
          classTodo={
            synced && (
              <Suspense fallback={null}>
                <ClassTodoRows result={feed} />
              </Suspense>
            )
          }
          classNew={
            synced && (
              <Suspense fallback={null}>
                <ClassNewRow result={feed} />
              </Suspense>
            )
          }
        />
      }
      // No Classroom yet (e.g. a single session): no tab, nothing to explain.
      classroom={
        hasClassroom ? (
          // Classrooms then everything by topic is the work; latest posts fold into a rail from tablets up (as Study plan).
          synced ? (
            <SidePanel
              label="New in your class"
              rail={
                <span aria-hidden className="grid justify-items-center gap-1 border-t border-line pt-3 text-[10px]">
                  <Megaphone strokeWidth={1.75} className="size-5 text-quant" />
                  New
                </span>
              }
              main={
                <div className="grid min-w-0 gap-6">
                  <ClassroomPanel classes={classes} own={own} email={student.email} readOnly={readOnly} />
                  <Suspense fallback={null}>
                    <ClassTopics result={feed} />
                  </Suspense>
                </div>
              }
            >
              <Suspense fallback={loading("what's new in your class")}>
                <ClassFeedSidebar result={feed} />
              </Suspense>
            </SidePanel>
          ) : (
            <ClassroomPanel classes={classes} own={own} email={student.email} readOnly={readOnly} />
          )
        ) : null
      }
    />
  );
}
