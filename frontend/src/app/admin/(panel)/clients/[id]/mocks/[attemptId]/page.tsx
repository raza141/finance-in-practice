import "katex/dist/katex.min.css";

import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { PageHeader } from "@/domains/admin/components/PageHeader";
import { AdminAuth } from "@/domains/admin/server/AdminAuth";
import { ClientRepository } from "@/domains/invoices/server/ClientRepository";
import { AttemptResults } from "@/domains/mocks/components/AttemptResults";
import { WrittenMarking } from "@/domains/mocks/components/MockAdminForms";
import { MockGrader } from "@/domains/mocks/services/MockGrader";
import { MockRepository } from "@/domains/mocks/server/MockRepository";
import { MockContract } from "@/domains/mocks/services/MockContract";

export const metadata: Metadata = { title: "Mock attempt" };

// Claude marks a session's written parts inside this page's action.
export const maxDuration = 300;

/** The owner reviews one of a client's mock attempts as the student sees it, notes included; nothing is editable. */
export default async function ClientMockAttemptPage({
  params,
}: PageProps<"/admin/clients/[id]/mocks/[attemptId]">) {
  await AdminAuth.requireOwner();
  const { id, attemptId } = await params;
  if (!MockContract.isUuid(id) || !MockContract.isUuid(attemptId)) notFound();
  const repo = MockRepository.fromEnv();
  const [client, attempt] = await Promise.all([
    ClientRepository.fromEnv()?.byId(id),
    repo?.attempt(attemptId, id),
  ]);
  if (!repo || !client || !attempt) notFound();
  const mock = await repo.byId(attempt.mockId);
  if (!mock) notFound();
  const [all, marks] =
    attempt.status === "completed"
      ? await Promise.all([
          repo.questions(mock.id),
          repo.writtenMarks(attempt.id),
        ])
      : [[], []];
  const byId = new Map(marks.map((m) => [m.questionId, m]));
  const written = MockGrader.subset(all, attempt.questionIds)
    .filter((q) => q.format === "cr")
    .map((q, i, list) => ({
      id: q.id,
      caseStart: i === 0 || list[i - 1].vignette !== q.vignette,
      number: q.number,
      points: q.points,
      awarded: byId.get(q.id)?.awarded ?? null,
      by: byId.get(q.id)?.by ?? null,
      draft: byId.get(q.id)?.draft ?? null,
      note: byId.get(q.id)?.note ?? "",
    }));

  return (
    <div className="max-w-5xl">
      <Link
        href={`/admin/clients/${client.id}#mocks`}
        className="text-sm text-quant underline decoration-ink/30 underline-offset-4 hover:decoration-current"
      >
        ← {client.name}
      </Link>
      <PageHeader
        title={`${client.name}: ${mock.title}`}
        description={`${MockContract.TYPES[mock.mockType]}${mock.source ? ` · ${mock.source}` : ""}`}
      />
      {attempt.status === "in_progress" ? (
        <p className="mt-6 text-sm text-muted">
          Still in progress: the results show here once they submit or their
          time runs out.
        </p>
      ) : (
        <div className="mt-6">
          <AttemptResults
            repo={repo}
            attempt={attempt}
            title={mock.title}
            readOnly
          />
          {written.length > 0 && (
            <WrittenMarking
              attemptId={attempt.id}
              clientId={client.id}
              released={Boolean(attempt.marksReleasedAt)}
              parts={written}
            />
          )}
        </div>
      )}
    </div>
  );
}
