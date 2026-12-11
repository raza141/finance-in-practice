import type { Metadata } from "next";

import { PendingButton } from "@/domains/admin/components/PendingButton";
import { EmailLink } from "@/domains/students/server/EmailLink";

export const metadata: Metadata = { title: "Sign in", robots: { index: false, follow: false } };

/** Where an emailed sign-in link lands. Signing in waits for the button: mail scanners open links before people do. */
export default async function ContinuePage({ searchParams }: PageProps<"/student/continue">) {
  const { t } = await searchParams;
  return (
    <div className="page-container grid min-h-[60vh] place-items-center py-16">
      <form action={EmailLink.PATH} method="post" className="grid w-full max-w-sm gap-6 rounded-3xl border border-ink/10 bg-canvas/70 p-8 text-center">
        <h1 className="text-3xl font-normal italic">Student portal</h1>
        <input type="hidden" name="t" value={typeof t === "string" ? t : ""} />
        <PendingButton pendingLabel="Signing in…" className="inline-flex h-11 items-center justify-center rounded-btn bg-gold px-6 font-semibold text-canvas hover:bg-gold-bright">
          Continue
        </PendingButton>
      </form>
    </div>
  );
}
