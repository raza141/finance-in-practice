"use server";

import { redirect } from "next/navigation";

import { Database } from "@/core/db/Database";
import { AdminAuth } from "@/domains/admin/server/AdminAuth";
import { ZonedCalendar } from "@/domains/booking/services/ZonedCalendar";
import { InvoiceContract } from "@/domains/invoices/services/InvoiceContract";
import { InvoiceMath } from "@/domains/invoices/services/InvoiceMath";
import type { Currency } from "@/domains/invoices/types";

import { BooksSync } from "../server/BooksSync";
import { JournalRepository } from "../server/JournalRepository";

const today = () => new ZonedCalendar(InvoiceContract.DEFAULT_TIME_ZONE).today();
const CURRENCIES = ["AED", "USD", "PKR", "GBP", "EUR"];

/**
 * A refund (money handed back out of a student's credit) or a write-off (a balance given up on). Owner only; both post to the books straight away.
 * A refund can't exceed the credit they hold, nor a write-off what they owe: the books would otherwise show money that does not exist.
 */
export async function addAdjustment(formData: FormData): Promise<void> {
  await AdminAuth.requireOwner();
  const sql = Database.sql();
  const journal = JournalRepository.fromEnv();
  if (!sql || !journal) throw new Error("DATABASE_URL is not configured");
  const clientId = String(formData.get("clientId") ?? "");
  const page = `/admin/clients/${clientId}`;
  const refuse = (reason: string): never => redirect(`${page}?notice=adjustment-refused&reason=${encodeURIComponent(reason)}#account`);
  const kind = formData.get("kind") === "write_off" ? "write_off" : "refund";
  const currency = String(formData.get("currency") ?? "AED");
  const amount = InvoiceMath.parseMajor(String(formData.get("amount") ?? ""));
  const raw = String(formData.get("onDate") ?? "");
  const onDate = /^\d{4}-\d{2}-\d{2}$/.test(raw) ? raw : today();
  const method = String(formData.get("method") ?? "bank") === "cash" ? "cash" : "bank";
  const note = String(formData.get("note") ?? "")
    .trim()
    .slice(0, 120);
  if (!CURRENCIES.includes(currency)) refuse("Pick a currency.");
  if (!amount || amount <= 0) return refuse("Enter an amount.");
  if (onDate > today()) refuse("Pick a date that is not in the future.");
  const known = (await sql`SELECT 1 FROM clients WHERE id = ${clientId}::uuid`).length > 0;
  if (!known) refuse("That student can't be found.");
  const { owedMinor, creditMinor } = await journal.position(clientId, currency as Currency);
  if (kind === "refund" && amount > creditMinor) refuse(`They hold ${InvoiceMath.money(creditMinor, currency as Currency)} in credit.`);
  if (kind === "write_off" && amount > owedMinor) refuse(`They owe ${InvoiceMath.money(owedMinor, currency as Currency)}.`);
  await sql`
    INSERT INTO account_adjustments (client_id, kind, on_date, amount_minor, currency, method, note)
    VALUES (${clientId}::uuid, ${kind}, ${onDate}::date, ${amount}, ${currency}, ${kind === "refund" ? method : null}, ${note})
  `;
  await BooksSync.journal();
  redirect(`${page}?notice=${kind === "refund" ? "refund-saved" : "writeoff-saved"}#account`);
}

/** Removing one reverses it in the books; the original stays on record. */
export async function removeAdjustment(formData: FormData): Promise<void> {
  await AdminAuth.requireOwner();
  const sql = Database.sql();
  if (!sql) throw new Error("DATABASE_URL is not configured");
  const clientId = String(formData.get("clientId") ?? "");
  await sql`DELETE FROM account_adjustments WHERE id = ${String(formData.get("id") ?? "")}::uuid AND client_id = ${clientId}::uuid`;
  await BooksSync.journal();
  redirect(`/admin/clients/${clientId}?notice=adjustment-removed#account`);
}
