import { notFound } from "next/navigation";

import { JournalRepository } from "@/domains/accounting/server/JournalRepository";
import { StatementRepository } from "@/domains/accounting/server/StatementRepository";
import { SettingsRepository } from "@/domains/settings/server/SettingsRepository";

import { BankAccountRepository } from "../server/BankAccountRepository";
import { ClientRepository } from "../server/ClientRepository";
import { Ledger } from "../services/Ledger";
import type { StatementPeriod } from "../services/StatementLink";
import { OnePagePrint } from "./OnePagePrint";
import { PrintButton } from "./PrintButton";
import { StatementDocument } from "./StatementDocument";

/** A client's statement as a printable page. The caller decides who may see it. */
export async function StatementPreview({
  clientId,
  from,
  to,
}: StatementPeriod) {
  const [client, entries, settings, banks, usage] = await Promise.all([
    ClientRepository.fromEnv()?.byId(clientId),
    StatementRepository.entries(clientId),
    SettingsRepository.load(),
    BankAccountRepository.fromEnv()?.all() ?? [],
    JournalRepository.fromEnv()?.usage(clientId) ?? [],
  ]);
  if (!client) notFound();

  return (
    // -mt-20 cancels the root <main> padding reserved for the (hidden) site navbar.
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
