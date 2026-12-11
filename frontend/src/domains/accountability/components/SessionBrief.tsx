import "server-only";

import Link from "next/link";

import type { CalBookingDetail } from "@/domains/booking/server/CalComClient";
import { LosProgressRepository } from "@/domains/curriculum/server/LosProgressRepository";
import { MockRepository } from "@/domains/mocks/server/MockRepository";
import type { AttemptSummary } from "@/domains/mocks/types";

import { AccountabilityRepository } from "../server/AccountabilityRepository";
import { StudyFormat as F } from "../services/StudyFormat";
import { StudyProgress } from "../services/StudyProgress";

const DAY = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Dubai", day: "numeric", month: "short" });
// ponytail: with no past session on record, the brief looks back two weeks.
const FALLBACK_DAYS = 14;

/**
 * The tutor's brief before the next session, on the client page: since their last session, the attempts they finished,
 * the topics they missed or flagged, what they asked, and where their study plan stands. Owner only (the page checks).
 */
export async function SessionBrief({
  clientId,
  bookings,
  loggedDays,
  attempts,
}: {
  clientId: string;
  bookings: readonly CalBookingDetail[] | null;
  loggedDays: readonly (string | null)[];
  attempts: readonly AttemptSummary[];
}) {
  const now = new Date().getTime();
  const past = [
    ...(bookings ?? []).filter((b) => b.status.toLowerCase() === "accepted" && Date.parse(b.end) < now).map((b) => Date.parse(b.start)),
    ...loggedDays.flatMap((d) => (d ? [Date.parse(`${d}T00:00:00+04:00`)] : [])),
  ];
  const last = past.length ? new Date(Math.max(...past)) : null;
  const since = last ?? new Date(now - FALLBACK_DAYS * 86_400_000);
  const next = (bookings ?? [])
    .filter((b) => b.status.toLowerCase() === "accepted" && Date.parse(b.start) > now)
    .map((b) => new Date(b.start))
    .sort((a, b) => a.getTime() - b.getTime())[0];

  const mocks = MockRepository.fromEnv();
  const [missed, questionAsks, losAsks, facts] = await Promise.all([
    mocks?.missedSince(clientId, since) ?? [],
    mocks?.askQueue() ?? [],
    LosProgressRepository.fromEnv()?.askQueue() ?? [],
    AccountabilityRepository.fromEnv()?.facts(clientId) ?? [],
  ]).catch((error) => {
    console.error("admin: could not load the session brief", error);
    return [[], [], [], []] as const;
  });
  const done = attempts.filter((a) => a.status === "completed" && a.submittedAt && a.submittedAt > since);
  const asks = [...questionAsks.filter((a) => a.clientId === clientId), ...losAsks.filter((a) => a.clientId === clientId)];
  const progress = facts[0] ? StudyProgress.of(facts[0], new Date(now)) : null;

  return (
    <section aria-labelledby="brief-heading" className="mt-5 rounded-xl border border-line p-4 text-sm">
      <h2 id="brief-heading" className="font-semibold text-ink">
        Before the next session{next ? ` (${DAY.format(next)})` : ""}
        <span className="font-normal text-muted">{last ? ` · since ${DAY.format(last)}` : ` · last ${FALLBACK_DAYS} days`}</span>
      </h2>
      <dl className="mt-3 grid gap-3 sm:grid-cols-2">
        <div>
          <dt className="text-muted">Plan</dt>
          <dd className="text-ink">
            {progress
              ? [
                  progress.onTrack ? `On-Track ${progress.onTrack.score}` : null,
                  `${F.hours(progress.plan.hoursDone)} of ${progress.goal.targetHours} h`,
                  `${progress.streak.current}-day streak`,
                  progress.lastActive ? `last studied ${DAY.format(new Date(`${progress.lastActive}T12:00:00+04:00`))}` : null,
                ]
                  .filter(Boolean)
                  .join(" · ")
              : "No study goal"}
          </dd>
        </div>
        <div>
          <dt className="text-muted">Finished</dt>
          <dd className="text-ink">
            {done.length === 0
              ? "Nothing"
              : done.map((a) => `${a.mockTitle}${a.score !== null ? ` ${a.score}/${a.total}` : ""}`).join(" · ")}
          </dd>
        </div>
        <div>
          <dt className="text-muted">Missed or flagged</dt>
          <dd className="text-ink">
            {missed.length === 0
              ? "Nothing"
              : missed.map((m) => `${m.topic} ${m.wrong} wrong${m.flagged ? `, ${m.flagged} flagged` : ""}`).join(" · ")}
          </dd>
        </div>
        <div>
          <dt className="text-muted">Asked</dt>
          <dd className="text-ink">
            {asks.length === 0 ? "Nothing" : (
              <Link href="/admin/accountability#ask-heading" className="text-quant underline decoration-ink/30 underline-offset-4">
                {F.count(asks.length, "question")} on the Tutor Board
              </Link>
            )}
          </dd>
        </div>
      </dl>
    </section>
  );
}
