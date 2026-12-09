"use server";

import { redirect } from "next/navigation";

import { AdminAuth } from "@/domains/admin/server/AdminAuth";
import { ZonedCalendar } from "@/domains/booking/services/ZonedCalendar";
import { Database } from "@/core/db/Database";
import { InvoiceContract } from "@/domains/invoices/services/InvoiceContract";
import { InvoiceMath } from "@/domains/invoices/services/InvoiceMath";

import { BooksSync } from "../server/BooksSync";
import { JournalRepository } from "../server/JournalRepository";

const TAB = "/admin/accounts?tab=expenses";
const today = () => new ZonedCalendar(InvoiceContract.DEFAULT_TIME_ZONE).today();
const refuse = (reason: string): never => redirect(`${TAB}&refused=${encodeURIComponent(reason)}`);

/** An expense (petrol, meals, software…) or a drawing, entered by hand. It posts to the books straight away. Owner only. */
export async function addExpense(formData: FormData): Promise<void> {
  await AdminAuth.requireOwner();
  const sql = Database.sql();
  if (!sql) throw new Error("DATABASE_URL is not configured");
  const kind = formData.get("kind") === "drawing" ? "drawing" : "expense";
  const account = kind === "drawing" ? "32000" : String(formData.get("account") ?? "");
  const amount = InvoiceMath.parseMajor(String(formData.get("amount") ?? ""));
  const spentOn = String(formData.get("spentOn") ?? "");
  const paidFrom = String(formData.get("paidFrom") ?? "");
  const note = String(formData.get("note") ?? "")
    .trim()
    .slice(0, 120);
  if (!amount || amount <= 0) refuse("Enter an amount.");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(spentOn) || spentOn > today()) refuse("Pick a date that is not in the future.");
  if (!["bank", "cash", "owner"].includes(paidFrom) || (kind === "drawing" && paidFrom === "owner")) refuse("Choose where the money came from.");
  const valid = (await JournalRepository.fromEnv()?.expenseAccounts())?.some((a) => a.code === account);
  if (kind === "expense" && !valid) refuse("Choose an account.");
  await sql`INSERT INTO expenses (spent_on, kind, account, amount_minor, paid_from, note) VALUES (${spentOn}, ${kind}, ${account}, ${amount}, ${paidFrom}, ${note})`;
  await BooksSync.journal();
  redirect(TAB);
}

/** Removing an entry reverses it in the books; the original stays on record. */
export async function removeExpense(formData: FormData): Promise<void> {
  await AdminAuth.requireOwner();
  const sql = Database.sql();
  if (!sql) throw new Error("DATABASE_URL is not configured");
  await sql`DELETE FROM expenses WHERE id = ${String(formData.get("id") ?? "")}::uuid`;
  await BooksSync.journal();
  redirect(TAB);
}

/** Closes the books up to a day (nothing is dated on or before it any more), or reopens them when left empty. */
export async function closePeriod(formData: FormData): Promise<void> {
  await AdminAuth.requireOwner();
  const sql = Database.sql();
  if (!sql) throw new Error("DATABASE_URL is not configured");
  const day = String(formData.get("through") ?? "");
  if (day && (!/^\d{4}-\d{2}-\d{2}$/.test(day) || day > today())) redirect("/admin/accounts?tab=expenses&refused=Pick+a+day+up+to+today.");
  await sql`UPDATE billing_settings SET closed_through = ${day || null}::date`;
  redirect(TAB);
}
