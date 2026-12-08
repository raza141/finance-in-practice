import { ChevronRight, ClipboardCheck } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { JsonLd } from "@/core/components/seo/JsonLd";
import { BookButton } from "@/core/components/ui/BookButton";
import { StructuredData } from "@/core/seo/StructuredData";
import { FinancialCalculator } from "@/domains/calculator";

const DESCRIPTION =
  "Free BA II Plus calculator online for CFA® and FRM® prep, keyed like the real one: TVM, NPV, IRR, amortization, bonds and dates. Shows every keystroke.";

export const metadata: Metadata = {
  title: "BA II Plus Calculator Online for CFA® & FRM®: TVM, NPV, IRR",
  description: DESCRIPTION,
  alternates: { canonical: "/financial-calculator" },
  // Its own link preview (LinkedIn, WhatsApp, Reddit), not the home page's; the picture is opengraph-image.png beside this file.
  openGraph: { type: "website", url: "/financial-calculator", title: "Free BA II Plus calculator online for CFA® and FRM®", description: DESCRIPTION },
  twitter: { card: "summary_large_image", title: "Free BA II Plus calculator online for CFA® and FRM®", description: DESCRIPTION },
};

// Every question here is answered word for word on the page (Google ignores FAQ markup that isn't visible).
const FAQ = [
  {
    question: "How do I calculate NPV on a financial calculator?",
    answer:
      "Press CF, then 2ND CLR WORK. Key CF0 as a negative number and press ENTER, then ↓ to each cash flow C01, C02 … and its frequency F01, F02 …, pressing ENTER after each. Press NPV, key the rate as a percentage (20, not 0.20), ENTER, ↓, then CPT.",
  },
  {
    question: "How do I calculate IRR on a financial calculator?",
    answer: "Enter the cash flows in the CF worksheet as for NPV, then press IRR and CPT. If you see Error 5, the cash flows never change sign: make the initial investment negative.",
  },
  {
    question: "Does it work like the BA II Plus?",
    answer:
      "Yes. The keys and worksheets follow the BA II Plus layout CFA® and FRM® candidates learn on: TVM, CF, NPV, IRR, AMORT, BOND, DATE, ICONV, statistics and depreciation, with 2ND functions in gold. It is an unofficial study aid, not a Texas Instruments product.",
  },
  {
    question: "What does Error 5 mean?",
    answer:
      "There is no answer because the cash flows never change sign. Money you pay out must be negative and money you receive positive: enter the price or deposit as PV with +|−, then compute again.",
  },
  {
    question: "Why is my answer wrong after the last problem?",
    answer:
      "The TVM keys keep their values until you clear them. Press 2ND CLR TVM before each new problem, and check P/Y: the display shows P/Y when it is not 1, and BGN when payments are at the start of each period.",
  },
  {
    question: "How do I switch between END and BGN?",
    answer: "Press 2ND BGN, then 2ND SET to switch, then 2ND QUIT. BGN shows on the display while it is on.",
  },
  {
    question: "Can I use this calculator in the CFA® exam?",
    answer:
      "No. The CFA® and FRM® exams allow only approved physical calculators. Use this one to learn and check the keystrokes, then practise the same steps on your own calculator.",
  },
  {
    question: "Does the calculator keep my work?",
    answer: "Yes. Settings, memories and worksheet values stay on this device, in this browser, including when you float the calculator or open it in a mock exam.",
  },
  {
    question: "How do I keep the calculator on top of other windows?",
    answer: "Press Float. In Chrome, Edge and Firefox it opens in a small window that stays on top of other apps, such as a PDF or the CFA Institute Learning Ecosystem. In Safari on a Mac it opens as a small separate window. Phones and tablets keep it on the page.",
  },
] as const;

const NEXT = [
  { href: "/cfa/questions", title: "CFA® Question Bank", detail: "Free exam-style questions with full solutions, by topic" },
  { href: "/cfa/diagnostic", title: "Free CFA® Level I diagnostic", detail: "10 questions, your score by topic in about 15 minutes" },
] as const;

function Key({ children }: { children: string }) {
  return <kbd className="rounded border border-line bg-surface-raised px-1.5 py-0.5 font-sans text-sm font-semibold text-ink">{children}</kbd>;
}

function Steps({ steps, answer }: { steps: readonly string[]; answer: string }) {
  return (
    <p className="mt-3 flex flex-wrap items-center gap-1.5 text-base leading-8">
      {steps.map((s, i) =>
        /^\d+$/.test(s) ? (
          <span key={i} className="tabular-nums">
            {s}
          </span>
        ) : (
          <Key key={i}>{s}</Key>
        ),
      )}
      <span className="font-bold tabular-nums">= {answer}</span>
    </p>
  );
}

export default function CalculatorPage() {
  return (
    <div className="page-container pt-10 pb-16 lg:pt-12 lg:pb-24">
      <JsonLd
        data={StructuredData.graph([
          StructuredData.webApplication({
            name: "FiP Financial Calculator: BA II Plus calculator online",
            path: "/financial-calculator",
            description: DESCRIPTION,
            features: ["Time value of money (N, I/Y, PV, PMT, FV) with P/Y, C/Y and BGN", "Uneven cash flows: NPV and IRR", "Amortization", "Interest conversion", "Bond price, yield and accrued interest", "Statistics and regression (LIN, Ln, EXP, PWR, 1-V)", "Depreciation (SL, SYD, DB, DBX)", "Keystroke tape"],
          }),
          { ...StructuredData.faq(FAQ), "@context": undefined },
          StructuredData.breadcrumbs([{ name: "Financial calculator", path: "/financial-calculator" }]),
        ])}
      />
      <h1 className="text-3xl leading-tight font-semibold sm:text-4xl">BA II Plus calculator online for CFA® and FRM®</h1>

      <div className="mt-8">
        <FinancialCalculator mode="full" />
      </div>

      <section aria-labelledby="examples" className="mt-16 max-w-3xl">
        <h2 id="examples" className="text-2xl font-semibold">
          Worked examples
        </h2>
        <h3 className="mt-6 text-lg font-semibold">Future value of 1,000 at 6% for 10 years</h3>
        <Steps steps={["2ND", "CLR TVM", "10", "N", "6", "I/Y", "1000", "+|−", "PV", "CPT", "FV"]} answer="1,790.8477" />
        <h3 className="mt-8 text-lg font-semibold">NPV and IRR of uneven cash flows at 20%</h3>
        <p className="mt-2 text-muted">CF0 −7,000, then 3,000, 4,000, and 5,000 for four years.</p>
        <Steps steps={["CF", "2ND", "CLR WORK", "7000", "+|−", "ENTER", "↓", "3000", "ENTER", "↓", "↓", "4000", "ENTER", "↓", "↓", "5000", "ENTER", "↓", "4", "ENTER", "NPV", "20", "ENTER", "↓", "CPT"]} answer="7,266.4395" />
        <Steps steps={["IRR", "CPT"]} answer="52.7054%" />
      </section>

      <section aria-labelledby="faq" className="mt-16 max-w-3xl">
        <h2 id="faq" className="text-2xl font-semibold">
          Questions
        </h2>
        <div className="mt-4 divide-y divide-line border-y border-line">
          {FAQ.map((f) => (
            <details key={f.question} className="py-4">
              <summary className="cursor-pointer pl-5 -indent-5 font-semibold text-ink marker:text-quant">{f.question}</summary>
              <p className="mt-2 text-muted">{f.answer}</p>
            </details>
          ))}
        </div>
      </section>

      <section aria-labelledby="next" className="mt-16">
        <h2 id="next" className="text-2xl font-semibold">
          Practise with real exam questions
        </h2>
        <ul className="mt-4 divide-y divide-line rounded-3xl border border-line bg-canvas/70 backdrop-blur">
          {NEXT.map(({ href, title, detail }) => (
            <li key={href}>
              <Link href={href} className="flex items-center gap-4 px-6 py-5 transition-colors hover:bg-ink/5 focus-visible:outline-2 focus-visible:outline-quant">
                <ClipboardCheck aria-hidden className="size-6 shrink-0 text-muted" />
                <span className="min-w-0">
                  <span className="block font-semibold">{title}</span>
                  <span className="block text-sm text-muted">{detail}</span>
                </span>
                <ChevronRight aria-hidden className="ml-auto size-5 shrink-0 text-muted" />
              </Link>
            </li>
          ))}
        </ul>
        <div className="mt-8 flex flex-wrap items-center gap-4">
          <p className="text-lg font-semibold">Stuck on a calculation?</p>
          <BookButton size="lg" />
        </div>
      </section>

      <p className="mt-16 max-w-3xl text-sm text-muted">
        Unofficial CFA® and FRM® study aid inspired by BA II Plus™ workflows. Not affiliated with Texas Instruments, CFA Institute or GARP. On-screen calculators are not permitted in
        proctored exams.
      </p>
    </div>
  );
}
