import type { ReactNode } from "react";

import { Logo } from "@/core/components/layout/Logo";
import { WHATSAPP_GLYPH } from "@/core/components/ui/WhatsAppButton";
import { siteConfig } from "@/core/config/site";
import { SettingsContract } from "@/domains/settings/services/SettingsContract";
import type { BillingSettings } from "@/domains/settings/types";


/** Gold, letter-spaced section label: From, Bill to, Details, Payment desk, Terms. */
export const LABEL = " text-xs font-semibold text-gold ";
/** Row label inside a section. */
export const ROW_LABEL = " text-xs whitespace-nowrap text-slate-500 ";

const STAMP: Record<string, string> = {
  paid: "border-emerald-400 text-emerald-300",
  accepted: "border-emerald-400 text-emerald-300",
  void: "border-red-400 text-red-300",
  declined: "border-red-400 text-red-300",
  expired: "border-gold text-gold",
  draft: "border-slate-400 text-slate-300",
};

/**
 * The paper every billing document prints on: navy header with the logo (name and
 * tagline), the title and number, and the navy footer (courses and website). In print it fills the A4 page
 * (just under 297mm, so rounding never adds a blank page) and the footer sits
 * at the bottom edge. Site palette on white; the
 * navy bands force background printing so the light logo stays visible.
 */
export function DocumentFrame({
  title,
  number,
  stamp,
  settings,
  children,
}: {
  title: string;
  number: string | null;
  /** Status shown beside the number, e.g. "paid" or "void". */
  stamp?: string | null;
  settings: BillingSettings;
  children: ReactNode;
}) {
  const { business } = settings;
  return (
    <article
      data-invoice
      className="mx-auto w-full max-w-3xl overflow-hidden bg-white font-sans text-slate-800 shadow-xl [-webkit-print-color-adjust:exact] [print-color-adjust:exact] print:flex print:min-h-[296mm] print:max-w-none print:flex-col print:shadow-none"
    >
      <header className="flex flex-wrap items-center justify-between gap-6 border-b-4 border-gold bg-canvas bg-grid-lines px-8 py-7 sm:px-12 print:py-4">
        <Logo height={44} />
        <div className="text-right">
          <h1 className="font-serif text-3xl font-semibold text-white ">{title}</h1>
          <div className="mt-1 flex items-center justify-end gap-3">
            {stamp && STAMP[stamp] && (
              <span className={`rounded border px-2 py-0.5 text-xs font-bold ${STAMP[stamp]}`}>{stamp}</span>
            )}
            {number && <span className="font-mono text-lg text-gold">{number}</span>}
          </div>
        </div>
      </header>
      <div className="px-8 py-10 sm:px-12 print:flex print:flex-1 print:flex-col print:py-5">{children}</div>
      <footer className="grid gap-1.5 border-t-4 border-gold bg-canvas bg-grid-lines px-8 py-6 text-center sm:px-12 print:py-3">
        {/* Name and tagline are in the header logo; address and phone are in the body. */}
        <p className=" text-xs font-semibold text-gold ">{siteConfig.letterhead.courses}</p>
        <p className="flex flex-wrap items-center justify-center gap-x-5 gap-y-1 text-xs text-slate-300">
          {business.phone && (
            <span className="inline-flex items-center gap-1.5">
              <Icon path={WHATSAPP_GLYPH} fill />
              {business.phone}
            </span>
          )}
          {business.website && (
            <span className="inline-flex items-center gap-1.5">
              <Icon path={CALENDAR} />
              {business.website}
            </span>
          )}
        </p>
      </footer>
    </article>
  );
}

/** The business block; the TRN prints only on tax documents (it is snapshotted on the document). */
export function FromBlock({ settings, trn }: { settings: BillingSettings; trn: string }) {
  const { business } = settings;
  return (
    <div>
      <h2 className={LABEL}>From</h2>
      <p className="mt-3 font-serif text-lg font-bold text-canvas">{business.name}</p>
      <p className="mt-1 text-slate-500">
        {[business.address, business.email, trn && `TRN: ${trn}`].filter(Boolean).map((line) => (
          <span key={line} className="block">
            {line}
          </span>
        ))}
      </p>
    </div>
  );
}

/** "Thank you, Khawla." and one short line; WhatsApp and booking sit in the footer. */
export function ThankYou({ firstName, message }: { firstName: string; message: string }) {
  return (
    <section className="mt-8 break-inside-avoid border-t border-slate-200 pt-6 print:mt-3 print:pt-3">
      <div className="border-l-4 border-gold pl-5">
        <h2 className="font-serif text-xl font-semibold text-canvas print:text-lg">Thank you{firstName ? `, ${firstName}` : ""}.</h2>
        <p className="mt-1 text-sm text-slate-500">{message}</p>
      </div>
    </section>
  );
}

/** Numbered terms from Settings ("Title: text" per line); nothing when empty. */
/** The numbered terms from Settings; `omit` drops the term with that title (e.g. "Payment" once an invoice is paid). */
export function TermsBlock({ text, omit }: { text: string; omit?: string }) {
  const terms = SettingsContract.terms(text).filter(([title]) => !omit || title.toLowerCase() !== omit.toLowerCase());
  if (terms.length === 0) return null;
  return (
    <section className="mt-10 break-inside-avoid print:mt-3">
      <h2 className={LABEL}>Terms</h2>
      <ol className="mt-3 grid list-decimal gap-1.5 pl-5 print:mt-2 print:gap-1 text-xs leading-relaxed text-slate-500 marker:text-slate-500">
        {terms.map(([title, body], index) => (
          <li key={index}>
            {title && <span className="font-semibold text-slate-900">{title}:</span>} {body}
          </li>
        ))}
      </ol>
    </section>
  );
}

/** A labelled block of free text (notes, consultancy sections); nothing when empty. */
export function TextBlock({ title, text, className = "mt-8 print:mt-5" }: { title: string; text: string; className?: string }) {
  if (!text.trim()) return null;
  return (
    <section className={`${className} break-inside-avoid`}>
      <h2 className={LABEL}>{title}</h2>
      <p className="mt-3 text-sm leading-relaxed whitespace-pre-line text-slate-600">{text}</p>
    </section>
  );
}


/** Lucide calendar, for the booking link. */
const CALENDAR = "M8 2v4M16 2v4M3 10h18M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Z";

/** A 14px footer icon in the text colour: WhatsApp is a filled glyph, the calendar an outline. */
function Icon({ path, fill = false }: { path: string; fill?: boolean }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width="14"
      height="14"
      aria-hidden
      {...(fill ? { fill: "currentColor" } : { fill: "none", stroke: "currentColor", strokeWidth: 1.8, strokeLinecap: "round", strokeLinejoin: "round" })}
    >
      <path d={path} />
    </svg>
  );
}
