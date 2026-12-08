import { Calculator, ChevronRight } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Free tools for CFA® and FRM® candidates",
  description: "Free study tools from Finance in Practice for CFA® and FRM® candidates, starting with an online financial calculator that shows every keystroke.",
  alternates: { canonical: "/tools" },
};

// Rows, not tiles (docs/brand.md §7). Add a row when a tool goes live; no placeholders.
const TOOLS = [{ href: "/financial-calculator", icon: Calculator, title: "Financial calculator", detail: "TVM, cash flows, amortization, interest conversion and bonds" }] as const;

export default function ToolsPage() {
  return (
    <div className="page-container max-w-3xl pt-10 pb-16 lg:pt-12 lg:pb-24">
      <h1 className="text-3xl leading-tight font-semibold sm:text-4xl">Tools</h1>
      <ul className="mt-8 divide-y divide-line rounded-3xl border border-line bg-canvas/70 backdrop-blur">
        {TOOLS.map(({ href, icon: Icon, title, detail }) => (
          <li key={href}>
            <Link href={href} className="flex items-center gap-4 px-6 py-5 transition-colors hover:bg-ink/5 focus-visible:outline-2 focus-visible:outline-quant">
              <Icon aria-hidden className="size-6 shrink-0 text-muted" />
              <span className="min-w-0">
                <span className="block font-semibold">{title}</span>
                <span className="block text-sm text-muted">{detail}</span>
              </span>
              <ChevronRight aria-hidden className="ml-auto size-5 shrink-0 text-muted" />
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
