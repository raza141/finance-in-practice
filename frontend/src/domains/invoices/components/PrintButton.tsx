"use client";

import type { ReactNode } from "react";

/** Opens the browser's print dialog ("Save as PDF" lives there). */
export function PrintButton({
  className = "",
  children = "Print / Save as PDF",
}: {
  className?: string;
  children?: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={() => window.print()}
      className={`print:hidden ${className}`}
    >
      {children}
    </button>
  );
}
