import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { PasswordForm } from "@/domains/students/components/AccountForms";
import { StudentAuth } from "@/domains/students/server/StudentAuth";

export const metadata: Metadata = { title: "Password", robots: { index: false, follow: false } };

export default async function PasswordPage() {
  const student = await StudentAuth.current();
  if (!student) redirect("/student");
  return (
    <div className="page-container grid min-h-[60vh] place-items-center py-16">
      <div className="w-full max-w-md rounded-3xl border border-ink/10 bg-canvas/70 p-8 backdrop-blur">
        <h1 className="mb-6 text-3xl font-semibold">Password</h1>
        <PasswordForm />
        <Link href="/student" className="mt-6 inline-block text-sm text-quant underline decoration-ink/30 underline-offset-4 hover:decoration-current">
          Back to the portal
        </Link>
      </div>
    </div>
  );
}
