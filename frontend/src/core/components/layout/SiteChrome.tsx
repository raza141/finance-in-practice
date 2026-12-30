"use client";

import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

/** Marketing chrome (navbar, footer, chat button), hidden inside the admin panel, on client invoices and in the student portal, its mock exams and its notes (they have their own bar). */
export function SiteChrome({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  if (
    pathname === "/admin" ||
    pathname.startsWith("/admin/") ||
    pathname.startsWith("/invoice/") ||
    pathname.startsWith("/statement/") ||
    pathname === "/student" ||
    pathname.startsWith("/student/mocks/") ||
    pathname.startsWith("/student/notes") ||
    pathname.startsWith("/student/study")
  )
    return null;
  return children;
}
