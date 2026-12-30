import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";

import { StatementPreview } from "@/domains/invoices/components/StatementPreview";
import { StatementLink } from "@/domains/invoices/services/StatementLink";

// Holds a client's personal data: never indexed, and the secret URL never leaks as a referrer.
export const metadata: Metadata = {
  title: "Statement",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

/** The statement attached to a WhatsApp message: the gateway prints it through this signed link, which lasts an hour. */
export default async function SignedStatementPage({
  params,
}: PageProps<"/statement/[token]">) {
  await connection(); // per request: the link expires
  const period = StatementLink.read(
    decodeURIComponent((await params).token),
    process.env.WHATSAPP_GATEWAY_SECRET?.trim(),
  );
  if (!period) notFound();
  return <StatementPreview {...period} />;
}
