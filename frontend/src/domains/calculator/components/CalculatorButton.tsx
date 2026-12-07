"use client";

import { Calculator } from "lucide-react";
import { useState } from "react";

import { CalculatorDock } from "./CalculatorDock";

/** A Calculator button that opens the calculator floating over the page (question bank). */
export function CalculatorButton({ className = "" }: { className?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        aria-controls="page-calculator"
        className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-sm font-semibold text-muted transition-colors hover:bg-ink/5 hover:text-ink focus-visible:outline-2 focus-visible:outline-quant ${className}`}
      >
        <Calculator aria-hidden className="size-4" />
        Calculator
      </button>
      {open && <CalculatorDock id="page-calculator" floating onClose={() => setOpen(false)} />}
    </>
  );
}
