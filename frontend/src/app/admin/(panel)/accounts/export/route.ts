import { AdminAuth } from "@/domains/admin/server/AdminAuth";
import { JournalRepository } from "@/domains/accounting/server/JournalRepository";

const ISO = /^\d{4}-\d{2}-\d{2}$/;
const cell = (v: string | number) => (/[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v));

/** The journal as a CSV (one row per line, in AED fils turned to dirhams), for an accountant or a spreadsheet. */
export async function GET(request: Request) {
  await AdminAuth.requireOwner();
  const repo = JournalRepository.fromEnv();
  if (!repo) return new Response("Database not configured", { status: 503 });
  const q = new URL(request.url).searchParams;
  const from = ISO.test(q.get("from") ?? "") ? q.get("from") : null;
  const to = ISO.test(q.get("to") ?? "") ? q.get("to") : null;
  const rows = await repo.lines(from, to);
  const out = [["Date", "Source", "Kind", "Revision", "Currency", "Memo", "Account", "Debit", "Credit"].join(",")];
  for (const r of rows)
    out.push(
      [r.date, r.source, r.kind, r.revision, r.currency, r.memo, r.account, (r.debit / 100).toFixed(2), (r.credit / 100).toFixed(2)].map(cell).join(","),
    );
  return new Response(out.join("\n"), {
    headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="journal-${from ?? "start"}-${to ?? "today"}.csv"` },
  });
}
