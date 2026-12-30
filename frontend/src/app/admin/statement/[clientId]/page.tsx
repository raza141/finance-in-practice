import type { Metadata } from "next";

import { AdminAuth } from "@/domains/admin/server/AdminAuth";
import { StatementPreview } from "@/domains/invoices/components/StatementPreview";
import { ClientRepository } from "@/domains/invoices/server/ClientRepository";

const ISO = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;

/** The days asked for: "from" and "to" (either may be left open); a bare month still works. */
async function periodOf(
  searchParams: PageProps<"/admin/statement/[clientId]">["searchParams"],
): Promise<{ from: string | null; to: string | null }> {
  const query = await searchParams;
  const pick = (key: string) =>
    typeof query[key] === "string" && ISO.test(query[key] as string)
      ? (query[key] as string)
      : null;
  const month =
    typeof query.month === "string" &&
    /^\d{4}-(0[1-9]|1[0-2])$/.test(query.month)
      ? query.month
      : null;
  return month
    ? { from: `${month}-01`, to: `${month}-31` }
    : { from: pick("from"), to: pick("to") };
}

/** File name: "Statement-2026-10-Khawla-Abdullah". */
export async function generateMetadata({
  params,
  searchParams,
}: PageProps<"/admin/statement/[clientId]">): Promise<Metadata> {
  await AdminAuth.requireOwner();
  const client = await ClientRepository.fromEnv()?.byId(
    (await params).clientId,
  );
  const name = client?.name.trim().replace(/[^\p{L}\p{N}]+/gu, "-") ?? "client";
  const { from, to } = await periodOf(searchParams);
  return {
    title: {
      absolute: `Statement-${[from, to].filter(Boolean).join("-to-") || "all"}-${name}`,
    },
    robots: { index: false, follow: false },
  };
}

/** A client's statement for a period: a preview with a Print / Save as PDF button. Admins only. */
export default async function StatementPage({
  params,
  searchParams,
}: PageProps<"/admin/statement/[clientId]">) {
  await AdminAuth.requireOwner();
  const { clientId } = await params;
  return (
    <StatementPreview clientId={clientId} {...await periodOf(searchParams)} />
  );
}
