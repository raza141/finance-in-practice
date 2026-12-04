"use server";

import { redirect } from "next/navigation";

import { StudentAuth } from "@/domains/students/server/StudentAuth";

import { WhatsAppOutbox } from "../server/WhatsAppOutbox";
import { WhatsAppChoices } from "../services/WhatsAppChoices";

/** The student's own WhatsApp choices (/student/whatsapp). Server actions are public POST endpoints: re-check the session. */
export async function saveWhatsAppChoices(form: FormData): Promise<void> {
  const student = await StudentAuth.current();
  if (!student) redirect("/student");
  const on = form.getAll("on").filter((v): v is string => typeof v === "string");
  await WhatsAppOutbox.fromEnv()?.setMuted(student.id, WhatsAppChoices.fromForm(on));
  redirect("/student/whatsapp?saved=1");
}
