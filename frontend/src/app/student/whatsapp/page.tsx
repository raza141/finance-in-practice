import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { PendingButton } from "@/domains/admin/components/PendingButton";
import { StudentAuth } from "@/domains/students/server/StudentAuth";
import { saveWhatsAppChoices } from "@/domains/whatsapp/actions/choices";
import { WhatsAppOutbox } from "@/domains/whatsapp/server/WhatsAppOutbox";
import { WhatsAppChoices } from "@/domains/whatsapp/services/WhatsAppChoices";

export const metadata: Metadata = { title: "WhatsApp messages", robots: { index: false, follow: false } };

/** Which WhatsApp messages the student gets. Payment messages always go, so they aren't offered. */
export default async function WhatsAppChoicesPage({ searchParams }: PageProps<"/student/whatsapp">) {
  const [student, { saved }] = await Promise.all([StudentAuth.current(), searchParams]);
  if (!student) redirect("/student");
  const muted = (await WhatsAppOutbox.fromEnv()?.muted(student.id)) ?? [];
  return (
    <div className="page-container grid min-h-[60vh] place-items-center py-16">
      <div className="w-full max-w-md rounded-3xl border border-ink/10 bg-canvas/70 p-8 backdrop-blur">
        <h1 className="text-3xl font-semibold">WhatsApp messages</h1>
        <form action={saveWhatsAppChoices} className="mt-6">
          <fieldset className="grid gap-1">
            <legend className="sr-only">Messages to get</legend>
            {WhatsAppChoices.GROUPS.map((g) => (
              <label key={g.id} className="flex cursor-pointer items-center gap-3 rounded-lg px-2 py-3 hover:bg-ink/5">
                <input type="checkbox" name="on" value={g.id} defaultChecked={!muted.includes(g.id)} className="size-4 accent-[var(--color-gold)]" />
                {g.label}
              </label>
            ))}
            <label className="flex items-center gap-3 px-2 py-3 text-muted">
              <input type="checkbox" checked disabled className="size-4" />
              Invoices, receipts and payment reminders
            </label>
          </fieldset>
          <div className="mt-6 flex items-center gap-4">
            <PendingButton
              pendingLabel="Saving…"
              className="inline-flex h-11 items-center rounded-btn bg-gold px-6 font-semibold text-canvas hover:bg-gold-bright"
            >
              Save
            </PendingButton>
            {saved && (
              <p role="status" className="text-sm text-muted">
                Saved
              </p>
            )}
          </div>
        </form>
        <Link href="/student" className="mt-6 inline-block text-sm text-quant underline decoration-ink/30 underline-offset-4 hover:decoration-current">
          Back to the portal
        </Link>
      </div>
    </div>
  );
}
