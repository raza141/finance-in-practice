"use server";

import { redirect } from "next/navigation";

import { AdminAuth } from "@/domains/admin/server/AdminAuth";

import { BooksSync } from "../server/BooksSync";

/** "Update now" on the Accounts page: the calendar and the books, then back to the page. */
export async function syncBooks(): Promise<void> {
  await AdminAuth.requireOwner();
  await BooksSync.run();
  redirect("/admin/accounts");
}
