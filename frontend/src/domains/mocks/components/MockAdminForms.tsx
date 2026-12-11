"use client";

import {
  startTransition,
  useActionState,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";

import { FIELD, Field } from "@/domains/admin/components/FormField";
import { PendingButton } from "@/domains/admin/components/PendingButton";

import {
  addAccessGrant,
  addMockQuestions,
  designMock,
  saveBankQuestion,
  saveMock,
  setMockAccess,
  uploadBankQuestions,
  type MockActionState,
} from "../actions/mocks";
import {
  markWithClaude,
  releaseWrittenMarks,
  saveWrittenMark,
} from "../actions/marking";
import { MockContract } from "../services/MockContract";
import { MockExhibits } from "../services/MockExhibits";
import type {
  BankFilter,
  CfaLevel,
  MarkDraft,
  MockAudience,
  MockExam,
  MockQuestion,
  MockStudent,
  MockType,
  QuestionFormat,
  QuestionTags,
  QuestionUsage,
} from "../types";
import { QuestionPreview } from "./QuestionPreview";

const SAVE =
  "h-10 rounded-md px-5 text-sm font-semibold bg-quant/15 text-quant hover:bg-quant/25";

/** CFA level: which half of the bank a question or an assessment belongs to. */
function LevelSelect({
  value,
  className = FIELD,
}: {
  value: CfaLevel;
  className?: string;
}) {
  return (
    <select name="level" defaultValue={value} className={className}>
      {Object.entries(MockContract.LEVELS).map(([v, label]) => (
        <option key={v} value={v}>
          {label}
        </option>
      ))}
    </select>
  );
}

function Notice({ state }: { state: MockActionState }) {
  if (!state) return null;
  return (
    <div
      role={state.ok ? "status" : "alert"}
      className={`text-sm ${state.ok ? "text-emerald-300" : "text-gold"}`}
    >
      <p>{state.message}</p>
      {state.errors && (
        <ul className="mt-2 max-h-64 list-disc overflow-y-auto pl-5 text-xs">
          {state.errors.map((e) => (
            <li key={e}>{e}</li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Submits without React's reset after the action, so ticks and choices stay as they were sent (as SettingsForm). */
function keep(action: (data: FormData) => void) {
  return (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    startTransition(() => action(data));
  };
}

function SaveButton({
  busy,
  busyLabel,
  disabled = false,
  children,
}: {
  busy: boolean;
  busyLabel: string;
  disabled?: boolean;
  children: string;
}) {
  return (
    <button
      type="submit"
      disabled={busy || disabled}
      aria-busy={busy}
      className={`${SAVE} disabled:cursor-wait disabled:opacity-60`}
    >
      {busy ? busyLabel : children}
    </button>
  );
}

/** A new draft (no `mock`) or its details. `practice`: the topic and chapter types, otherwise the mock types. */
export function MockExamForm({
  mock,
  practice = mock ? MockContract.isPractice(mock.mockType) : false,
}: {
  mock?: MockExam;
  practice?: boolean;
}) {
  const [state, action] = useActionState(saveMock, null);
  const types = Object.entries(MockContract.TYPES).filter(
    ([value]) => MockContract.isPractice(value as MockType) === practice,
  );
  return (
    <form action={action} className="grid gap-4 sm:grid-cols-2">
      {mock && <input type="hidden" name="id" value={mock.id} />}
      <Field label="Title" className="sm:col-span-2">
        <input
          name="title"
          required
          minLength={3}
          maxLength={120}
          defaultValue={mock?.title}
          placeholder={
            practice
              ? "Inventories: end of chapter"
              : "Book 3 · Financial Statement Analysis"
          }
          className={FIELD}
        />
      </Field>
      <Field
        label="Level"
        hint={
          mock?.questionCount
            ? "Questions already in it stay; new ones come from this level's bank."
            : "Level II draws whole item sets (a vignette and its questions)."
        }
      >
        <LevelSelect value={mock?.level ?? 1} />
      </Field>
      <Field label="Type">
        <select
          name="mockType"
          defaultValue={mock?.mockType ?? types[0][0]}
          className={FIELD}
        >
          {types.map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </Field>
      <Field
        label="Duration (minutes)"
        hint={
          mock?.attempted
            ? "Open attempts keep the time they started with."
            : practice
              ? "Up to you: give a practice set plenty of time if it shouldn't feel timed."
              : `CFA pace is ${MockContract.MINUTES_PER_QUESTION[1]} min a question at Level I, ${MockContract.MINUTES_PER_QUESTION[2]} at Level II, ${MockContract.MINUTES_PER_QUESTION[3]} at Level III. Full syllabus sits in two sessions (half the questions each) with this time per session and an optional 30-minute break: 135 at Level I, 132 at Levels II and III. Other types are one sitting.`
        }
      >
        <input
          name="durationMinutes"
          type="number"
          required
          min={1}
          max={600}
          defaultValue={mock?.durationMinutes}
          className={FIELD}
        />
      </Field>
      <Field label="Book or source" className="sm:col-span-2">
        <input
          name="source"
          maxLength={120}
          defaultValue={mock?.source}
          placeholder="Book 2: Quantitative Methods, or Random pool"
          className={FIELD}
        />
      </Field>
      <div className="flex items-center gap-4 sm:col-span-2">
        <PendingButton pendingLabel="Saving…" className={SAVE}>
          {mock ? "Save details" : practice ? "Create set" : "Create mock"}
        </PendingButton>
        <Notice state={state} />
      </div>
    </form>
  );
}

/** The question sheet for the bank: a CSV file, or rows copied from Excel and pasted. */
export function BankUploadForm() {
  const [state, action] = useActionState(uploadBankQuestions, null);
  return (
    <form action={action} className="grid gap-4">
      <p className="text-sm text-muted">
        <a
          href="/templates/mock-questions-template.xlsx"
          download
          className="text-quant underline decoration-ink/30 underline-offset-4 hover:decoration-current"
        >
          Download the Excel template
        </a>{" "}
        (the columns, topic and answer dropdowns, and examples of a question
        set, a table and a term-structure chart). Add Chapter, Usage, Level (1
        or 2) and Why_A, Why_B, Why_C (why that option tempts) columns if you
        want them; Number is optional.
      </p>
      <Field
        label="Use these questions in"
        hint="For rows with no Usage. Mock-only questions never appear in practice sets, so students can't see them early."
      >
        <select name="usage" defaultValue="mock" className={FIELD}>
          {Object.entries(MockContract.USAGES).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </Field>
      <Field
        label="Level"
        hint="For rows with no Level column. Level II: repeat the case text exactly in the Vignette cell of each of its questions, so they stay one item set."
      >
        <LevelSelect value={1} />
      </Field>
      <Field
        label="CSV file"
        hint="In Excel: File → Save As → CSV UTF-8. Maths as $…$ or $$…$$; amounts like $40m stay text, but write \$ for a dollar sign that could pair up."
      >
        <input
          name="file"
          type="file"
          accept=".csv,.tsv,.txt,text/csv"
          className={`${FIELD} text-sm`}
        />
      </Field>
      <Field
        label="…or paste the rows from Excel"
        hint="Select the whole table including the header row, copy, paste here."
      >
        <textarea
          name="paste"
          rows={6}
          className={`${FIELD} font-mono text-xs`}
          placeholder={
            "Topic\tChapter\tUsage\tVignette (Optional)\tQuestion\tOption_A\tOption_B\tOption_C\tCorrect_Option\tExplanation (Optional)"
          }
        />
      </Field>
      <details className="rounded-lg border border-line p-3 text-sm">
        <summary className="cursor-pointer font-medium">
          Tables and charts (FSA statements, term structures)
        </summary>
        <p className="mt-2 text-muted">
          In the Vignette, Question or Explanation cell, one row per line
          (Alt+Enter in Excel). The first row is the header. A title line just
          above is optional: &ldquo;Exhibit 1: …&rdquo; or &ldquo;Table:
          …&rdquo; for a table, &ldquo;Chart: …&rdquo; to draw the rows as a
          line chart.
        </p>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <pre className="overflow-x-auto rounded-md bg-canvas/80 p-3 font-mono text-xs">
            {
              "Exhibit 1: Delta Corp (AED m)\n| Item | 2025 | 2024 |\n| Revenue | 840 | 790 |\n| COGS | (510) | (480) |\n| LIFO reserve | 26 | 18 |"
            }
          </pre>
          <pre className="overflow-x-auto rounded-md bg-canvas/80 p-3 font-mono text-xs">
            {
              "Chart: Spot rate curve\n| Maturity (years) | Spot rate (%) |\n| 1 | 3.20 |\n| 2 | 3.65 |\n| 3 | 3.90 |\n| 5 | 4.10 |"
            }
          </pre>
        </div>
        <p className="mt-2 text-muted">
          Up to 40 rows, 8 columns and 3 lines per chart. Cells take maths ($…$)
          and bold (**…**). A broken table is reported by row number and nothing
          is saved.
        </p>
      </details>
      <div className="flex flex-wrap items-start gap-4">
        <PendingButton pendingLabel="Checking…" className={SAVE}>
          Upload questions
        </PendingButton>
        <Notice state={state} />
      </div>
    </form>
  );
}

const BOX =
  "flex items-center gap-2 rounded-md border border-line px-3 py-2 text-sm has-[:checked]:border-quant/70";

export type BankTopic = {
  topic: string;
  questions: {
    id: string;
    usage: QuestionUsage;
    label: string;
    summary: ReactNode;
    preview: ReactNode;
  }[];
};

const NUMBER =
  "h-9 w-20 rounded-md border border-line bg-canvas/70 px-2 text-ink outline-none focus:border-quant/70";

/** The numbers and ticks of a pick from the bank. Ticked questions count towards their topic's number; the rest are drawn at random. */
function useBankPick() {
  const [counts, setCounts] = useState<Record<string, string>>({});
  const [ticked, setTicked] = useState<Set<string>>(() => new Set());
  const toggle = (id: string) =>
    setTicked((t) => {
      const next = new Set(t);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  const picked = (t: BankTopic) =>
    Math.max(
      t.questions.filter((q) => ticked.has(q.id)).length,
      Math.min(Number(counts[t.topic]) || 0, t.questions.length),
    );
  return { counts, setCounts, ticked, toggle, picked };
}

function BankTopicList({
  topics,
  pick,
}: {
  topics: BankTopic[];
  pick: ReturnType<typeof useBankPick>;
}) {
  const { counts, setCounts, ticked, toggle, picked } = pick;
  return (
    <ul className="divide-y divide-line rounded-lg border border-line">
      {topics.map((t) => {
        const tickedHere = t.questions.filter((q) => ticked.has(q.id)).length;
        return (
          <li key={t.topic} className="p-4">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
              <p className="min-w-0 basis-full font-medium sm:basis-0 sm:flex-1">
                {t.topic}{" "}
                <span className="font-mono text-xs text-muted">
                  {t.questions.length} available
                </span>
              </p>
              <input type="hidden" name="topic" value={t.topic} />
              <label className="flex items-center gap-2 text-sm text-muted">
                Questions
                <input
                  name="count"
                  type="number"
                  min={0}
                  max={t.questions.length}
                  placeholder="0"
                  value={counts[t.topic] ?? ""}
                  onChange={(e) =>
                    setCounts((c) => ({ ...c, [t.topic]: e.target.value }))
                  }
                  className={NUMBER}
                />
              </label>
              <span className="font-mono text-xs whitespace-nowrap text-muted sm:w-36 sm:text-right">
                {tickedHere > 0 && (
                  <span className="text-quant">{tickedHere} ticked · </span>
                )}
                {picked(t)} chosen
              </span>
            </div>
            <details className="mt-2">
              <summary className="cursor-pointer text-sm text-quant">
                Pick questions
              </summary>
              <ul className="mt-2 grid gap-1">
                {t.questions.map((q) => (
                  <li
                    key={q.id}
                    className="rounded-md border border-line px-3 py-2 has-[:checked]:border-quant/70"
                  >
                    <label className="flex items-start gap-3 text-sm">
                      <input
                        type="checkbox"
                        name="q"
                        value={q.id}
                        checked={ticked.has(q.id)}
                        onChange={() => toggle(q.id)}
                        className="mt-1"
                      />
                      <span className="min-w-0">
                        <span className="line-clamp-2">{q.summary}</span>
                        <span className="block font-mono text-xs text-muted">
                          {q.label}
                        </span>
                      </span>
                    </label>
                    <details className="mt-1 pl-7">
                      <summary className="cursor-pointer text-xs text-muted">
                        Preview
                      </summary>
                      <div className="mt-2 text-sm">{q.preview}</div>
                    </details>
                  </li>
                ))}
              </ul>
            </details>
          </li>
        );
      })}
    </ul>
  );
}

const PICK_SELECT =
  "h-9 rounded-md border border-line bg-canvas/70 px-2 text-ink";

/** The bank's own tag values, so the pick's dropdowns only offer what's there. */
export type BankFilterOptions = ReturnType<typeof MockContract.filterOptions>;

function PickSelect({
  label,
  name,
  value,
  options,
}: {
  label: string;
  name: string;
  value: string;
  options: [string, string][];
}) {
  if (!options.length) return null;
  return (
    <label className="grid gap-1 text-sm text-muted">
      {label}
      <select name={name} defaultValue={value} className={PICK_SELECT}>
        <option value="">All</option>
        {options.map(([v, l]) => (
          <option key={v} value={v}>
            {l}
          </option>
        ))}
      </select>
    </label>
  );
}

/**
 * Whose past assessments to keep out of the pick, and the bank's tags to draw from; reloads the page so the
 * counts and lists are the real ones. `everyone`: the mock is grant-only, so by default everyone with access counts.
 * `add`: the mock page's add panel, kept open.
 */
export function SeenFilter({
  students,
  student,
  everyone = false,
  add = false,
  level,
  filter,
  options,
}: {
  students: MockStudent[];
  student: string;
  everyone?: boolean;
  add?: boolean;
  /** The Design page picks its level here too; a mock's own page has it fixed. */
  level?: CfaLevel;
  filter: BankFilter;
  options: BankFilterOptions;
}) {
  const own = (list: string[]) => list.map((v) => [v, v] as [string, string]);
  return (
    <form className="mb-4 flex flex-wrap items-end gap-2">
      {level && (
        <label className="grid gap-1 text-sm text-muted">
          Level
          <LevelSelect value={level} className={PICK_SELECT} />
        </label>
      )}
      {add && <input type="hidden" name="add" value="1" />}
      <PickSelect
        label="Chapter"
        name="chapter"
        value={filter.chapter}
        options={own(options.chapters)}
      />
      <PickSelect
        label="Source"
        name="source"
        value={filter.source}
        options={own(options.sources)}
      />
      <PickSelect
        label="Session"
        name="session"
        value={filter.session}
        options={own(options.sessions)}
      />
      <PickSelect
        label="Difficulty"
        name="difficulty"
        value={filter.difficulty}
        options={Object.entries(MockContract.DIFFICULTIES)}
      />
      <PickSelect
        label="Type"
        name="kind"
        value={filter.kind}
        options={Object.entries(MockContract.KINDS)}
      />
      <label className="grid gap-1 text-sm text-muted">
        Leave out questions already seen by
        <select name="student" defaultValue={student} className={PICK_SELECT}>
          <option value="">
            {everyone ? "Everyone with access" : "No one"}
          </option>
          {everyone && <option value="none">No one</option>}
          {students.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
      </label>
      <button
        type="submit"
        className="h-9 rounded-btn border border-line px-4 text-sm hover:border-quant/50"
      >
        Show
      </button>
    </form>
  );
}

/** The filter the page was drawn with, sent with the pick so the random draw keeps to it. */
function FilterFields({ filter }: { filter: BankFilter }) {
  return MockContract.filterEntries(filter).map(([k, v]) => (
    <input key={k} type="hidden" name={k} value={v} />
  ));
}

function AvoidFields({ avoid }: { avoid: string[] }) {
  return avoid.map((id) => (
    <input key={id} type="hidden" name="avoid" value={id} />
  ));
}

/** Adds to an existing assessment from the bank. */
export function MockBankForm({
  mockId,
  topics,
  filter,
  avoid,
}: {
  mockId: string;
  topics: BankTopic[];
  filter: BankFilter;
  avoid: string[];
}) {
  const [state, action, busy] = useActionState(addMockQuestions, null);
  const pick = useBankPick();
  const total = topics.reduce((n, t) => n + pick.picked(t), 0);

  return (
    <form onSubmit={keep(action)} className="grid gap-6">
      <input type="hidden" name="id" value={mockId} />
      <FilterFields filter={filter} />
      <AvoidFields avoid={avoid} />
      <BankTopicList topics={topics} pick={pick} />
      <div className="flex flex-wrap items-center gap-4">
        <SaveButton busy={busy} disabled={total === 0} busyLabel="Adding…">
          {`Add ${total} question${total === 1 ? "" : "s"}`}
        </SaveButton>
        <Notice state={state} />
      </div>
    </form>
  );
}

type BookScope = "all" | "one" | "some";

/** A whole draft in one go: which books, how many from each or which questions, and its details. The duration follows the CFA pace until it's typed. */
export function MockDesignForm({
  topics,
  avoid,
  level,
  filter,
}: {
  topics: BankTopic[];
  avoid: string[];
  level: CfaLevel;
  filter: BankFilter;
}) {
  const [state, action, busy] = useActionState(designMock, null);
  const pick = useBankPick();
  const [scope, setScope] = useState<BookScope>("all");
  const [books, setBooks] = useState<Set<string>>(() => new Set());
  const [mockType, setMockType] = useState<MockType>("book");
  const [duration, setDuration] = useState<string | null>(null);
  const [same, setSame] = useState("");

  // Only what this type may use: mock-only questions stay out of practice sets.
  const usages = MockContract.usages(mockType);
  const usable = topics
    .map((t) => ({
      ...t,
      questions: t.questions.filter((q) => usages.includes(q.usage)),
    }))
    .filter((t) => t.questions.length > 0);
  const shown = usable.filter((t) => scope === "all" || books.has(t.topic));
  const total = shown.reduce((n, t) => n + pick.picked(t), 0);
  const chooseBook = (topic: string) =>
    setBooks((b) => {
      if (scope === "one") return new Set([topic]);
      const next = new Set(b);
      if (!next.delete(topic)) next.add(topic);
      return next;
    });
  const applySame = (value: string) => {
    setSame(value);
    pick.setCounts((c) => ({
      ...c,
      ...Object.fromEntries(shown.map((t) => [t.topic, value])),
    }));
  };

  return (
    <form onSubmit={keep(action)} className="grid gap-6">
      <AvoidFields avoid={avoid} />
      <FilterFields filter={filter} />
      <input type="hidden" name="level" value={level} />
      <fieldset className="grid gap-3 rounded-lg border border-line p-4">
        <legend className="px-1 text-sm font-medium">Books</legend>
        <div className="flex flex-wrap gap-2">
          {(
            [
              ["all", "All books"],
              ["one", "One book"],
              ["some", "Selected books"],
            ] as const
          ).map(([value, label]) => (
            <label key={value} className={BOX}>
              <input
                type="radio"
                name="scope"
                value={value}
                checked={scope === value}
                onChange={() => {
                  setScope(value);
                  if (value === "one")
                    setBooks((b) => new Set([...b].slice(0, 1)));
                }}
              />
              {label}
            </label>
          ))}
        </div>
        {scope !== "all" && (
          <div className="flex flex-wrap gap-2">
            {usable.map((t) => (
              <label key={t.topic} className={BOX}>
                <input
                  type={scope === "one" ? "radio" : "checkbox"}
                  name="book"
                  checked={books.has(t.topic)}
                  onChange={() => chooseBook(t.topic)}
                />
                {t.topic}{" "}
                <span className="font-mono text-xs text-muted">
                  {t.questions.length}
                </span>
              </label>
            ))}
          </div>
        )}
      </fieldset>

      {shown.length > 0 ? (
        <div className="grid gap-3">
          <label className="flex items-center gap-2 justify-self-end text-sm text-muted">
            Same number for each book
            <input
              type="number"
              min={0}
              placeholder="0"
              value={same}
              onChange={(e) => applySame(e.target.value)}
              className={NUMBER}
            />
          </label>
          <BankTopicList topics={shown} pick={pick} />
        </div>
      ) : (
        <p className="text-sm text-muted">
          {usable.length === 0
            ? `No active questions can go in a ${MockContract.TYPES[mockType]} assessment. Practice types only use questions marked for practice in the question bank.`
            : "Choose a book above."}
        </p>
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Title" className="sm:col-span-2">
          <input
            name="title"
            required
            minLength={3}
            maxLength={120}
            placeholder="Recall mock: FSA and Derivatives"
            className={FIELD}
          />
        </Field>
        <Field label="Type">
          <select
            name="mockType"
            value={mockType}
            onChange={(e) => setMockType(e.target.value as MockType)}
            className={FIELD}
          >
            {Object.entries(MockContract.TYPES).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </Field>
        <Field
          label="Duration (minutes)"
          hint={`Set at the ${MockContract.LEVELS[level]} pace, ${MockContract.MINUTES_PER_QUESTION[level]} min a question${mockType === "full" ? ", per session (half the questions each)" : ""}. Type to change it.`}
        >
          <input
            name="durationMinutes"
            type="number"
            required
            min={1}
            max={600}
            value={duration ?? MockContract.minutes(total, mockType, level)}
            onChange={(e) => setDuration(e.target.value)}
            className={FIELD}
          />
        </Field>
        <Field label="Book or source" className="sm:col-span-2">
          <input
            name="mockSource"
            maxLength={120}
            defaultValue="Question bank"
            className={FIELD}
          />
        </Field>
      </div>
      <div className="flex flex-wrap items-center gap-4">
        <SaveButton busy={busy} disabled={total === 0} busyLabel="Building…">
          {`Build draft · ${total} question${total === 1 ? "" : "s"}`}
        </SaveButton>
        <Notice state={state} />
      </div>
    </form>
  );
}

const TEXT_FIELDS = [
  ["vignette", "Vignette (optional)", 6],
  ["question", "Question", 4],
  ["a", "Option A", 2],
  ["b", "Option B", 2],
  ["c", "Option C", 2],
  ["explanation", "Explanation (optional)", 4],
  [
    "whyA",
    "Why A tempts (optional: shown to a student who picks it wrongly)",
    2,
  ],
  ["whyB", "Why B tempts (optional)", 2],
  ["whyC", "Why C tempts (optional)", 2],
  ["template", "Answer template (optional)", 3],
] as const;
/** What each format leaves out of the form: a written part has no options, key or why notes; multiple choice no template. */
const HIDDEN: Record<QuestionFormat, readonly string[]> = {
  mc: ["template"],
  cr: ["a", "b", "c", "whyA", "whyB", "whyC"],
};
/** What can change once students have sat the question: none of it moves a score. */
const ALWAYS_EDITABLE: readonly string[] = [
  "explanation",
  "whyA",
  "whyB",
  "whyC",
];
type QuestionFields = Record<
  | "topic"
  | "chapter"
  | "correct"
  | "format"
  | "points"
  | (typeof TEXT_FIELDS)[number][0],
  string
>;

/** One bank question, added (no `question`) or edited; `copying` starts a new one from `question`. The preview beside it is as students will see it. */
export function MockQuestionForm({
  question,
  copying = false,
  locked = false,
  topics,
  chapters,
  back,
}: {
  question?: MockQuestion &
    QuestionTags & { chapter: string; usage: QuestionUsage; level: CfaLevel };
  copying?: boolean;
  /** Students have started an assessment with it: only the chapter, use, level, explanation and why notes can change. */
  locked?: boolean;
  topics: string[];
  chapters: string[];
  /** Where saving returns to. */
  back?: string;
}) {
  const [state, action, busy] = useActionState(saveBankQuestion, null);
  const [f, setF] = useState<QuestionFields>(() => ({
    topic: question?.topic ?? "",
    chapter: question?.chapter ?? "",
    correct: question?.correct ?? "A",
    format: question?.format ?? "mc",
    points: question?.points ? String(question.points) : "",
    template: question?.template ?? "",
    vignette: question?.vignette ?? "",
    question: question?.question ?? "",
    a: question?.options[0] ?? "",
    b: question?.options[1] ?? "",
    c: question?.options[2] ?? "",
    explanation: question?.explanation ?? "",
    whyA: question?.why[0] ?? "",
    whyB: question?.why[1] ?? "",
    whyC: question?.why[2] ?? "",
  }));
  const set = (k: keyof QuestionFields) => (e: { target: { value: string } }) =>
    setF((v) => ({ ...v, [k]: e.target.value }));
  const exhibitProblems = [
    ...MockExhibits.problems(f.vignette, "Vignette"),
    ...MockExhibits.problems(f.question, "Question"),
    ...MockExhibits.problems(f.explanation, "Explanation"),
  ];

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <form onSubmit={keep(action)} className="grid content-start gap-4">
        {question && !copying && (
          <input type="hidden" name="questionId" value={question.id} />
        )}
        {back && <input type="hidden" name="back" value={back} />}
        <div className="grid grid-cols-[1fr_1fr_6rem] gap-3">
          <Field label="Topic">
            <input
              name="topic"
              required
              readOnly={locked}
              maxLength={80}
              list="mock-topics"
              value={f.topic}
              onChange={set("topic")}
              className={FIELD}
            />
            <datalist id="mock-topics">
              {topics.map((t) => (
                <option key={t} value={t} />
              ))}
            </datalist>
          </Field>
          <Field label="Chapter (optional)">
            <input
              name="chapter"
              maxLength={200}
              list="mock-chapters"
              value={f.chapter}
              onChange={set("chapter")}
              className={FIELD}
            />
            <datalist id="mock-chapters">
              {chapters.map((c) => (
                <option key={c} value={c} />
              ))}
            </datalist>
          </Field>
          {f.format === "cr" ? (
            <Field label="Points">
              <input
                name="points"
                type="number"
                min={1}
                max={MockContract.MAX_PART_POINTS}
                required
                readOnly={locked}
                value={f.points}
                onChange={set("points")}
                className={FIELD}
              />
            </Field>
          ) : (
            <Field label="Correct">
              <select
                name="correct"
                value={f.correct}
                onChange={set("correct")}
                className={FIELD}
              >
                {MockContract.LETTERS.filter(
                  (l) => !locked || l === f.correct,
                ).map((l) => (
                  <option key={l}>{l}</option>
                ))}
              </select>
            </Field>
          )}
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Use in">
            <select
              name="usage"
              defaultValue={question?.usage ?? "mock"}
              className={FIELD}
            >
              {Object.entries(MockContract.USAGES).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Level">
            <LevelSelect value={question?.level ?? 1} />
          </Field>
          <Field label="Format">
            <select
              name="format"
              value={f.format}
              onChange={set("format")}
              disabled={locked}
              className={FIELD}
            >
              {Object.entries(MockContract.FORMATS).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
            {locked && <input type="hidden" name="format" value={f.format} />}
          </Field>
          <Field label="Source">
            <input
              name="source"
              maxLength={120}
              defaultValue={question?.source}
              placeholder="FIP 2025 MOCK S1 - Mock 1"
              className={FIELD}
            />
          </Field>
          <Field label="Session">
            <input
              name="session"
              maxLength={7}
              pattern="\d{4} [Ss][12]"
              defaultValue={question?.session}
              placeholder="2025 S1"
              className={FIELD}
            />
          </Field>
          <Field label="Difficulty">
            <select
              name="difficulty"
              defaultValue={question?.difficulty ?? ""}
              className={FIELD}
            >
              <option value="">Not set</option>
              {Object.entries(MockContract.DIFFICULTIES).map(
                ([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ),
              )}
            </select>
          </Field>
          <Field label="Type">
            <select
              name="kind"
              defaultValue={question?.kind ?? ""}
              className={FIELD}
            >
              <option value="">Not set</option>
              {Object.entries(MockContract.KINDS).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </Field>
        </div>
        {TEXT_FIELDS.filter(
          ([name]) => !HIDDEN[f.format as QuestionFormat].includes(name),
        ).map(([name, label, rows]) => (
          <Field
            key={name}
            label={
              name === "explanation" && f.format === "cr"
                ? "Guideline answer"
                : label
            }
          >
            <textarea
              name={name}
              rows={rows}
              required={
                name === "question" ||
                name.length === 1 ||
                (name === "explanation" && f.format === "cr")
              }
              readOnly={locked && !ALWAYS_EDITABLE.includes(name)}
              value={f[name]}
              onChange={set(name)}
              className={`${FIELD} font-mono text-xs`}
            />
          </Field>
        ))}
        <div className="flex flex-wrap items-start gap-4">
          <SaveButton busy={busy} busyLabel="Saving…">
            {question && !copying ? "Save question" : "Add question"}
          </SaveButton>
          <Notice state={state} />
        </div>
      </form>
      <section
        aria-label="Preview"
        className="content-start lg:sticky lg:top-6 lg:max-h-[calc(100vh-3rem)] lg:overflow-y-auto"
      >
        <p className="text-xs text-muted ">Preview</p>
        {exhibitProblems.length > 0 && (
          <ul role="alert" className="mt-2 list-disc pl-5 text-xs text-gold">
            {exhibitProblems.map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ul>
        )}
        <div className="mt-3 rounded-lg border border-line p-4 text-sm">
          {f.question || f.vignette ? (
            <QuestionPreview
              q={{
                ...f,
                options: [f.a, f.b, f.c],
                format: f.format as QuestionFormat,
                points: Number(f.points) || 0,
              }}
            />
          ) : (
            <p className="text-muted">Type the question to see it here.</p>
          )}
        </div>
      </section>
    </div>
  );
}

/** One client's new grant: a product or one mock, from a day until a day (blank: no end). */
export function AccessGrantForm({
  clientId,
  mocks,
}: {
  clientId: string;
  mocks: Pick<MockExam, "id" | "title">[];
}) {
  const [state, action] = useActionState(addAccessGrant, null);
  return (
    <form
      action={action}
      className="grid items-end gap-3 sm:grid-cols-[1fr_auto_auto_auto]"
    >
      <input type="hidden" name="clientId" value={clientId} />
      <Field label="Access to">
        <select name="target" defaultValue="mocks" className={FIELD}>
          {Object.entries(MockContract.PRODUCTS).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
          <optgroup label="One mock or set">
            {mocks.map((m) => (
              <option key={m.id} value={m.id}>
                {m.title}
              </option>
            ))}
          </optgroup>
        </select>
      </Field>
      <Field label="From">
        <input
          name="startsAt"
          type="date"
          required
          defaultValue={new Date().toISOString().slice(0, 10)}
          className={FIELD}
        />
      </Field>
      <Field label="Until (blank: no end)">
        <input name="endsAt" type="date" className={FIELD} />
      </Field>
      <PendingButton pendingLabel="Saving…" className={SAVE}>
        Grant
      </PendingButton>
      <div className="sm:col-span-4">
        <Notice state={state} />
      </div>
    </form>
  );
}

/** Who can see and start the mock: everyone, students on ticked courses, or only students with a grant. */
export function MockAccessForm({
  mock,
  students,
  granted,
}: {
  mock: MockExam;
  students: MockStudent[];
  granted: string[];
}) {
  const [state, action, busy] = useActionState(setMockAccess, null);
  const [audience, setAudience] = useState<MockAudience>(mock.audience);
  const [query, setQuery] = useState("");
  // Courses as written on the clients' records, plus any the mock still names that no client has now.
  const courses = [
    ...new Set([...students.flatMap((s) => s.courses), ...mock.courses]),
  ].sort();
  const q = query.trim().toLowerCase();
  return (
    <form onSubmit={keep(action)} className="grid gap-4">
      <input type="hidden" name="id" value={mock.id} />
      <fieldset className="flex flex-wrap gap-2">
        <legend className="sr-only">Who can take this mock</legend>
        {Object.entries(MockContract.AUDIENCES).map(([value, label]) => (
          <label key={value} className={BOX}>
            <input
              type="radio"
              name="audience"
              value={value}
              defaultChecked={mock.audience === value}
              onChange={() => setAudience(value as MockAudience)}
            />
            {label}
          </label>
        ))}
      </fieldset>

      <fieldset hidden={audience !== "course"}>
        <legend className="text-xs text-muted ">Courses</legend>
        <div className="mt-2 flex flex-wrap gap-2">
          {courses.map((c) => (
            <label key={c} className={BOX}>
              <input
                type="checkbox"
                name="course"
                value={c}
                defaultChecked={mock.courses.includes(c)}
              />
              {c}{" "}
              <span className="font-mono text-xs text-muted">
                {students.filter((s) => s.courses.includes(c)).length}
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      <fieldset hidden={audience !== "clients"}>
        <legend className="text-xs text-muted ">Clients</legend>
        <p className="mb-2 text-sm text-muted">
          Students with a product grant on their client page can take it too,
          ticked or not.
        </p>
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Filter by name or email"
          className={FIELD}
        />
        <ul className="mt-2 grid max-h-72 gap-1 overflow-y-auto sm:grid-cols-2">
          {students.map((s) => (
            // Filtered rows are hidden, not removed, so their ticks still submit.
            <li
              key={s.id}
              hidden={!!q && !`${s.name} ${s.email}`.toLowerCase().includes(q)}
            >
              <label className={BOX}>
                <input
                  type="checkbox"
                  name="client"
                  value={s.id}
                  defaultChecked={granted.includes(s.id)}
                />
                <span className="min-w-0">
                  {s.name}{" "}
                  <span className="block truncate text-xs text-muted">
                    {s.email}
                  </span>
                </span>
              </label>
            </li>
          ))}
        </ul>
        <div className="mt-3 max-w-xs">
          <Field label="Newly ticked clients' access ends (blank: no end)">
            <input name="endsAt" type="date" className={FIELD} />
          </Field>
        </div>
      </fieldset>

      <div className="flex items-center gap-4">
        <SaveButton busy={busy} busyLabel="Saving…">
          Save access
        </SaveButton>
        <Notice state={state} />
      </div>
    </form>
  );
}

// --- Owner: marking written parts (Level III constructed response) ---

export interface MarkingPart {
  id: string;
  number: number;
  points: number;
  awarded: number | null;
  by: "claude" | "owner" | null;
  draft: MarkDraft | null;
  note: string;
  /** The first part of its case: the case's Claude button sits here. */
  caseStart: boolean;
}

const STATUS_MARK: Record<MarkDraft["elements"][number]["status"], string> = {
  hit: "✓",
  partial: "~",
  missed: "✗",
  beyond_n: "⊘",
  voided: "⊘",
};

function ClaudeButton({
  attemptId,
  clientId,
  questionId,
  children,
}: {
  attemptId: string;
  clientId: string;
  questionId?: string;
  children: string;
}) {
  const [state, action, busy] = useActionState(markWithClaude, null);
  return (
    <form action={action} className="flex flex-wrap items-center gap-3">
      <input type="hidden" name="attemptId" value={attemptId} />
      <input type="hidden" name="clientId" value={clientId} />
      {questionId && (
        <input type="hidden" name="questionId" value={questionId} />
      )}
      <SaveButton busy={busy} busyLabel="Claude is marking…">
        {children}
      </SaveButton>
      <Notice state={state} />
    </form>
  );
}

function PartMark({
  attemptId,
  clientId,
  part,
}: {
  attemptId: string;
  clientId: string;
  part: MarkingPart;
}) {
  const [state, action, busy] = useActionState(saveWrittenMark, null);
  const d = part.draft;
  return (
    <li className="rounded-md border border-line p-4">
      <p className="font-semibold">
        Q{part.number} · {part.awarded ?? "–"} / {part.points} points
        {part.by &&
          ` · ${part.by === "owner" ? "your mark" : "Claude's draft"}`}
      </p>
      {d && (
        <div className="mt-3 text-sm">
          <p>
            Claude: {d.awarded} / {part.points}. {d.reason}
          </p>
          {d.elements.length > 0 && (
            <ul className="mt-2 space-y-1">
              {d.elements.map((e, i) => (
                <li key={i}>
                  <span aria-label={e.status}>{STATUS_MARK[e.status]}</span>{" "}
                  {e.element} ({e.awarded}/{e.available})
                  {e.evidence && (
                    <span className="text-muted">: “{e.evidence}”</span>
                  )}
                </li>
              ))}
            </ul>
          )}
          {d.flags.length > 0 && (
            <p className="mt-2 text-gold">Check: {d.flags.join("; ")}</p>
          )}
        </div>
      )}
      <form onSubmit={keep(action)} className="mt-3 grid gap-3">
        <input type="hidden" name="attemptId" value={attemptId} />
        <input type="hidden" name="questionId" value={part.id} />
        <Field label="Points">
          <input
            name="awarded"
            type="number"
            min={0}
            max={part.points}
            step={0.5}
            required
            defaultValue={part.awarded ?? ""}
            className={`${FIELD} w-28`}
          />
        </Field>
        <Field label="Note to the student">
          <textarea
            name="note"
            rows={3}
            defaultValue={part.note}
            maxLength={MockContract.MAX_ANSWER}
            className={FIELD}
          />
        </Field>
        <div className="flex flex-wrap items-center gap-3">
          <SaveButton busy={busy} busyLabel="Saving…">
            Save mark
          </SaveButton>
          <Notice state={state} />
        </div>
      </form>
      {part.caseStart && (
        <div className="mt-3">
          <ClaudeButton
            attemptId={attemptId}
            clientId={clientId}
            questionId={part.id}
          >
            {d
              ? "Mark this case again with Claude"
              : "Mark this case with Claude"}
          </ClaudeButton>
        </div>
      )}
    </li>
  );
}

/** The owner marks an attempt's written parts: Claude drafts, the owner sets the points, then releases them to the student. */
export function WrittenMarking({
  attemptId,
  clientId,
  released,
  parts,
}: {
  attemptId: string;
  clientId: string;
  released: boolean;
  parts: MarkingPart[];
}) {
  const [state, action, busy] = useActionState(releaseWrittenMarks, null);
  const awarded = parts.reduce((s, p) => s + (p.awarded ?? 0), 0);
  const total = parts.reduce((s, p) => s + p.points, 0);
  return (
    <section aria-labelledby="marking" className="mt-10">
      <h2 id="marking" className="text-lg font-semibold">
        Written answers · {awarded} / {total} points
        {released ? " · released" : ""}
      </h2>
      <div className="mt-4 flex flex-wrap items-center gap-6">
        <ClaudeButton attemptId={attemptId} clientId={clientId}>
          Mark all with Claude
        </ClaudeButton>
        {!released && (
          <form action={action} className="flex flex-wrap items-center gap-3">
            <input type="hidden" name="attemptId" value={attemptId} />
            <SaveButton busy={busy} busyLabel="Releasing…">
              Release marks
            </SaveButton>
            <Notice state={state} />
          </form>
        )}
      </div>
      <ol className="mt-6 space-y-4">
        {parts.map((p) => (
          <PartMark
            key={p.id}
            attemptId={attemptId}
            clientId={clientId}
            part={p}
          />
        ))}
      </ol>
    </section>
  );
}
