"use server";

import { refresh, revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { JournalRepository } from "@/domains/accounting/server/JournalRepository";
import { AdminAuth } from "@/domains/admin/server/AdminAuth";
import { ZonedCalendar } from "@/domains/booking/services/ZonedCalendar";
import { InvoiceContract } from "@/domains/invoices/services/InvoiceContract";
import { InvoiceMath } from "@/domains/invoices/services/InvoiceMath";
import { OwnerNotice } from "@/domains/students/server/OwnerNotice";
import { StudentAuth } from "@/domains/students/server/StudentAuth";

import { PackageRepository } from "../server/PackageRepository";
import { PackageTable, type PackageFieldErrors } from "../services/PackageTable";

/** Admin → Pricing (owner), the student's request to change package, and the owner's answer. */

export interface PackageFormState {
  message?: string;
  errors?: PackageFieldErrors;
}

export async function savePackage(_state: PackageFormState, formData: FormData): Promise<PackageFormState> {
  await AdminAuth.requireOwner();
  const repo = PackageRepository.fromEnv();
  if (!repo) return { message: "The database is not configured." };
  const parsed = PackageTable.parse(Object.fromEntries(formData));
  if (!parsed.ok) return { errors: parsed.errors, message: "Please fix the highlighted fields." };
  const id = String(formData.get("id") ?? "");
  const saved = await repo.save(id || null, parsed.input);
  if (!saved) return { message: "This package no longer exists." };
  revalidatePath("/pricing");
  revalidatePath("/courses/[slug]", "page");
  redirect(`/admin/pricing?notice=${id ? "saved" : "created"}#p-${saved}`);
}

/** Signed-in student: ask to move to another package ("none" withdraws). The owner applies it in Clients. */
export async function requestPackage(formData: FormData): Promise<void> {
  const student = await StudentAuth.current();
  const repo = PackageRepository.fromEnv();
  if (!student || !repo) return;
  const raw = String(formData.get("package") ?? "");
  const wanted = raw === "none" ? null : await repo.byId(raw);
  if (raw !== "none" && !wanted?.isActive) return;
  if ((await repo.request(student.id, wanted?.id ?? null)) && wanted) {
    const { current } = await repo.ofClient(student.id);
    await OwnerNotice.send(
      `${student.name} asks to change package`,
      "Package change request",
      [
        ["Student", student.name],
        ["Now on", current?.name ?? "No package"],
        ["Wants", PackageTable.summary(wanted)],
        ["Next step", "Apply it on their client page, or close the request"],
      ],
      student.id,
    );
  }
  refresh();
}

/** Owner: put the client on a package from a start date, today or earlier (their old package agreement ends), or close their request. */
export async function applyPackage(formData: FormData): Promise<void> {
  await AdminAuth.requireOwner();
  const repo = PackageRepository.fromEnv();
  const clientId = String(formData.get("clientId"));
  const packageId = String(formData.get("packageId") ?? "");
  if (!repo) redirect(`/admin/clients/${clientId}?notice=package-refused`);
  if (formData.get("answer") === "dismiss") {
    await repo.request(clientId, null);
    redirect(`/admin/clients/${clientId}?notice=package-dismissed`);
  }
  // A past start date backdates it, so hours already taught since then count against the package.
  const today = new ZonedCalendar(InvoiceContract.DEFAULT_TIME_ZONE).today();
  const raw = String(formData.get("startsOn") ?? "");
  const startsOn = /^\d{4}-\d{2}-\d{2}$/.test(raw) && raw <= today ? raw : today;
  // An agreed price for this client (more or less than the package); blank keeps the package's.
  const priceMinor = InvoiceMath.parseMajor(String(formData.get("price") ?? ""));
  // When the hours lapse (the exam day); a package sold for hours needs one, a monthly fee may run on.
  const rawEnd = String(formData.get("endsOn") ?? "");
  const endsOn = /^\d{4}-\d{2}-\d{2}$/.test(rawEnd) && rawEnd >= startsOn ? rawEnd : null;
  if (!endsOn && (await repo.byId(packageId))?.billing === "package") redirect(`/admin/clients/${clientId}?notice=package-refused`);
  // Hours left on the package being replaced are never lost silently: the owner says whether they are forfeited, credited back, or carried onto the new one.
  const left = await JournalRepository.fromEnv()?.leftover(clientId, today);
  const choice = String(formData.get("leftover") ?? "");
  let leftover: { choice: "forfeit" | "credit" | "rollover"; minutes: number; valueMinor: number } | null = null;
  if (left) {
    const hours = Math.round((left.minutes / 60) * 100) / 100;
    const describe = `${hours} h worth ${InvoiceMath.money(left.valueMinor, "AED")} are left on their current package: `;
    if (choice !== "forfeit" && choice !== "credit" && choice !== "rollover") {
      redirect(
        `/admin/clients/${clientId}?notice=package-refused&reason=${encodeURIComponent(`${describe}choose what happens to them (forfeit, credit or roll over).`)}`,
      );
    }
    if (choice === "rollover" && (await repo.byId(packageId))?.billing !== "package") {
      redirect(`/admin/clients/${clientId}?notice=package-refused&reason=${encodeURIComponent("Hours can only roll over onto a fixed-hours package.")}`);
    }
    leftover = { choice, ...left };
  }
  const applied = await repo.assign(clientId, packageId, startsOn, { priceMinor: priceMinor || null, endsOn, leftover });
  redirect(`/admin/clients/${clientId}?notice=${applied ? "package-applied" : "package-refused"}`);
}
