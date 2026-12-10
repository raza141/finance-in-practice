import { BankAccountRepository } from "@/domains/invoices/server/BankAccountRepository";
import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { JournalRepository } from "@/domains/accounting/server/JournalRepository";
import { StatementRepository } from "@/domains/accounting/server/StatementRepository";
import { AdminAuth } from "@/domains/admin/server/AdminAuth";
import { OnePagePrint } from "@/domains/invoices/components/OnePagePrint";
import { PrintButton } from "@/domains/invoices/components/PrintButton";
import { StatementDocument } from "@/domains/invoices/components/StatementDocument";
import { ClientRepository } from "@/domains/invoices/server/ClientRepository";
import { Ledger } from "@/domains/invoices/services/Ledger";
import { SettingsRepository } from "@/domains/settings/server/SettingsRepository";

const ISO = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;

/** The days asked for: "from" and "to" (either may be left open); a bare month still works. */
async function periodOf(searchParams: PageProps<"/admin/statement/[clientId]">["searchParams"]): Promise<{ from: string | null; to: string | null }> {
  const query = await searchParams;
  const pick = (key: string) => (typeof query[key] === "string" && ISO.test(query[key] as string) ? (query[key] as string) : null);
  const month = typeof query.month === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(query.month) ? query.month : null;
  return month ? { from: `${month}-01`, to: `${month}-31` } : { from: pick("from"), to: pick("to") };
}

/** File name: "Statement-2026-10-Khawla-Abdullah". */
export async function generateMetadata({ params, searchParams }: PageProps<"/admin/statement/[clientId]">): Promise<Metadata> {
  await AdminAuth.requireOwner();
  const client = await ClientRepository.fromEnv()?.byId((await params).clientId);
  const name = client?.name.trim().replace(/[^\p{L}\p{N}]+/gu, "-") ?? "client";
  const { from, to } = await periodOf(searchParams);
  return { title: { absolute: `Statement-${[from, to].filter(Boolean).join("-to-") || "all"}-${name}` }, robots: { index: false, follow: false } };
}

/** A client's statement for a period: a preview with a Print / Save as PDF button. Admins only. */
export default async function StatementPage({ params, searchParams }: PageProps<"/admin/statement/[clientId]">) {
  await AdminAuth.requireOwner();
  const { clientId } = await params;
  const [client, entries, settings, banks, usage] = await Promise.all([
    ClientRepository.fromEnv()?.byId(clientId),
    StatementRepository.entries(clientId),
    SettingsRepository.load(),
    BankAccountRepository.fromEnv()?.all() ?? [],
    JournalRepository.fromEnv()?.usage(clientId) ?? [],
  ]);
  if (!client) notFound();
  const { from, to } = await periodOf(searchParams);

  return (
    <div className="-mt-20 min-h-screen bg-slate-200 px-4 py-10 print:m-0 print:bg-white print:p-0">
      <OnePagePrint />
      <p className="mx-auto mb-4 flex max-w-3xl flex-wrap items-center justify-end gap-3 text-sm text-slate-700 print:hidden">
        <PrintButton className="rounded-md bg-slate-900 px-4 py-2 text-white hover:bg-slate-700" />
      </p>
      <StatementDocument
        client={client}
        from={from}
        to={to}
        sections={Ledger.range(entries, from, to)}
        settings={settings}
        bank={banks.find((b) => b.isDefault) ?? banks[0] ?? null}
        usage={usage}
      />
    </div>
  );
}
