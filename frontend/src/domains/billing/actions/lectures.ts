"use server";

import { redirect } from "next/navigation";

import { AdminAuth } from "@/domains/admin/server/AdminAuth";
import { ZonedCalendar } from "@/domains/booking/services/ZonedCalendar";
import { ServiceRepository } from "@/domains/catalogue/server/ServiceRepository";
import { CatalogueContract } from "@/domains/catalogue/services/CatalogueContract";
import { AgreementRepository } from "@/domains/invoices/server/AgreementRepository";
import { ClientRepository } from "@/domains/invoices/server/ClientRepository";
import type { Client } from "@/domains/invoices/types";
import { InvoiceContract } from "@/domains/invoices/services/InvoiceContract";
import { InvoiceMath } from "@/domains/invoices/services/InvoiceMath";

import { LectureRepository } from "../server/LectureRepository";
import { BooksSync } from "@/domains/accounting/server/BooksSync";
import { LectureSyncJob } from "../server/LectureSyncJob";
import { LectureContract } from "../services/LectureContract";
import { LectureRules } from "../services/LectureRules";
import type { LectureDraft } from "../types";

/** Owner-only actions on the lecture ledger. Server actions are public POST endpoints: each re-checks the owner session. */

const PAGE = "/admin/lectures";
const TIME = new Intl.DateTimeFormat("en-GB", {
  weekday: "short",
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: InvoiceContract.DEFAULT_TIME_ZONE,
});

function back(notice: string, reason?: string, hash = ""): never {
  redirect(`${PAGE}?notice=${notice}${reason ? `&reason=${encodeURIComponent(reason.slice(0, 200))}` : ""}${hash}`);
}

async function repo(): Promise<LectureRepository> {
  await AdminAuth.requireOwner();
  const lectures = LectureRepository.fromEnv();
  if (!lectures) throw new Error("DATABASE_URL is not configured");
  return lectures;
}

export async function syncLectures(): Promise<void> {
  await repo();
  const { error } = await BooksSync.run();
  if (error) back("sync-failed", error);
  back("synced");
}

/** A past lecture typed by hand: for a student with no booking, or one the calendar never had. */
export async function addLecture(formData: FormData): Promise<void> {
  const lectures = await repo();
  const clients = ClientRepository.fromEnv();
  const agreements = AgreementRepository.fromEnv();
  if (!clients || !agreements) throw new Error("DATABASE_URL is not configured");
  const today = new ZonedCalendar(InvoiceContract.DEFAULT_TIME_ZONE).today();
  const { goLive } = await lectures.settings();
  const parsed = LectureContract.parse(Object.fromEntries(formData), today);
  if (!parsed.ok) back("add-refused", parsed.error, "#add");
  const input = parsed.value;

  // Who the lecture is for: the student who booked (made now if new), and for a group the others picked from the list.
  let booked = input.clientId ? await clients.byId(input.clientId) : null;
  if (!booked && !input.clientId) {
    booked =
      (input.newEmail ? await clients.byEmail(input.newEmail) : null) ??
      (await clients.byId(await clients.create({ name: input.newName, email: input.newEmail, phone: input.newPhone, address: "" })));
  }
  if (!booked) back("add-refused", "That student can't be found.", "#add");
  const students: Client[] = [booked];
  for (const id of input.others) {
    const found = await clients.byId(id);
    if (!found) back("add-refused", "A student of the group can't be found.", "#add");
    students.push(found);
  }
  // Everyone in the room: those picked plus the booking student's guests. The booking student pays for themselves and their guests.
  const groupSize = students.length + input.guests;

  // Nothing is written until every student's day is clear (or the owner said save anyway).
  if (formData.get("anyway") !== "on") {
    for (const student of students) {
      const mine = await lectures.since(goLive, { clientId: student.id });
      const clash = mine.find((l) => LectureRules.overlaps(l, { startsAt: input.startsAt, minutes: input.minutes }));
      if (clash) {
        back(
          "add-overlap",
          `${student.name} already has ${TIME.format(clash.startsAt)} (${clash.minutes} min, ${clash.source === "manual" ? "typed by hand" : "from the calendar"}). Tick "Save anyway" to keep both.`,
          "#add",
        );
      }
    }
  }

  const service = input.serviceId ? await ServiceRepository.fromEnv()?.byId(input.serviceId) : null;
  if (input.serviceId && !service) back("add-refused", "That service can't be found.", "#add");
  const day = LectureRules.dayOf(input.startsAt);
  for (const [index, client] of students.entries()) {
    const party = index === 0 ? 1 + input.guests : 1;
    const price = service ? CatalogueContract.priceOn(service.prices, "hour", client.planCurrency, day) : null;
    const priced = LectureRules.pricing(
      client,
      await agreements.forClient(client.id),
      day,
      price ? { minor: price.rateMinor, unit: "hour", currency: price.currency } : null,
    );
    // The rate typed here is what this student pays per hour (each student of a group pays it), even if a monthly fee would cover a one-on-one.
    const typed = input.rate !== null ? { minor: Math.round(input.rate * 100), unit: "hour" as const, currency: client.planCurrency } : null;
    const rate = typed ?? priced.rate;
    const draft: LectureDraft = {
      clientId: client.id,
      source: "manual",
      bookingUid: null,
      sessionLogId: null,
      kind: input.kind,
      groupSize: input.kind === "group" ? groupSize : null,
      partySize: input.kind === "group" ? party : 1,
      course: service?.name ?? "",
      serviceId: service?.id ?? null,
      startsAt: input.startsAt,
      delivery: "delivered",
      calendarMinutes: null,
      minutesOverride: input.minutes,
      billing: typed ? "per_lecture" : priced.billing,
      rateMinor: rate?.minor ?? null,
      rateUnit: rate?.unit ?? null,
      currency: rate?.currency ?? null,
      note: input.note,
    };
    await lectures.insertManual(draft, "owner");
  }
  await BooksSync.journal();
  back("added", students.map((c) => c.name).join(", "));
}

/** Cancelled or no-show: bill it (with an amount, default the full lecture) or leave it free. */
export async function billCancelled(formData: FormData): Promise<void> {
  const lectures = await repo();
  const bill = formData.get("bill") === "yes";
  const raw = String(formData.get("amount") ?? "").trim();
  const amount = raw === "" ? null : InvoiceMath.parseMajor(raw);
  if (raw !== "" && amount === null) back("rate-refused", "Enter the amount as a number.");
  if (!(await lectures.setBillCancelled(String(formData.get("id")), bill, bill ? amount : null))) back("rate-refused", "That lecture can't be changed.");
  back("saved");
}

export async function setLectureRate(formData: FormData): Promise<void> {
  const lectures = await repo();
  const id = String(formData.get("id"));
  const lecture = await lectures.byId(id);
  const minor = InvoiceMath.parseMajor(String(formData.get("rate") ?? ""));
  if (!lecture || minor === null || minor <= 0) back("rate-refused", "Enter the rate as a number.");
  const unit = formData.get("unit") === "session" ? "session" : "hour";
  const clients = ClientRepository.fromEnv();
  const client = await clients?.byId(lecture.clientId);
  if (!(await lectures.setRate(id, minor, unit, lecture.currency ?? client?.planCurrency ?? "AED")))
    back("rate-refused", "A billed lecture's rate can't change.");
  back("saved");
}

/** Remove a lecture that isn't on a document (typed by mistake, or one that never happened). */
export async function removeLecture(formData: FormData): Promise<void> {
  const lectures = await repo();
  if (!(await lectures.void(String(formData.get("id"))))) back("rate-refused", "A billed lecture can't be removed.");
  back("saved");
}

/** The owner confirms a hand-typed lecture is the calendar booking sync found. */
export async function linkLecture(formData: FormData): Promise<void> {
  const lectures = await repo();
  const uid = String(formData.get("uid") ?? "");
  if (!/^[A-Za-z0-9_-]{6,100}$/.test(uid) || !(await lectures.link(String(formData.get("id")), uid))) back("rate-refused", "Couldn't link them.");
  await LectureSyncJob.run({ apply: true });
  back("saved");
}

export async function keepAsBilled(formData: FormData): Promise<void> {
  const lectures = await repo();
  await lectures.clearReview(String(formData.get("id")));
  back("saved");
}
