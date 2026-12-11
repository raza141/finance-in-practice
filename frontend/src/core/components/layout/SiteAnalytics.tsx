"use client";

import { Analytics } from "@vercel/analytics/next";
import Link from "next/link";
import { usePathname } from "next/navigation";
import Script from "next/script";
import { useSyncExternalStore } from "react";

import { RAISED_PLAIN } from "@/core/components/ui/buttonStyles";

const GA_ID = "G-H43HNXYLXY";
const CONSENT_KEY = "fip-cookie-consent";
const CHANGE_EVENT = "fip:cookie-consent";

type Consent = "granted" | "denied";

/** Admin pages and private invoice links (their URLs carry an access token) never reach analytics. */
const isPrivate = (pathname: string) =>
  pathname.startsWith("/admin") || pathname.startsWith("/invoice/");

const readConsent = (): Consent | null => {
  try {
    const v = localStorage.getItem(CONSENT_KEY);
    return v === "granted" || v === "denied" ? v : null;
  } catch {
    return null;
  }
};

/** null clears the choice, which brings the banner back. */
const saveConsent = (value: Consent | null) => {
  try {
    if (value) localStorage.setItem(CONSENT_KEY, value);
    else localStorage.removeItem(CONSENT_KEY);
  } catch {}
  // Google's own opt-out switch: stops an already-loaded GA from sending anything more this visit.
  (window as unknown as Record<string, boolean>)[`ga-disable-${GA_ID}`] =
    value !== "granted";
  window.dispatchEvent(new Event(CHANGE_EVENT));
};

const subscribe = (onChange: () => void) => {
  window.addEventListener(CHANGE_EVENT, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(CHANGE_EVENT, onChange);
    window.removeEventListener("storage", onChange);
  };
};

/** Vercel Web Analytics (cookieless, always on) + Google Analytics 4 (cookies, only after the visitor accepts). */
export function SiteAnalytics() {
  const pathname = usePathname() ?? "";
  // undefined on the server, so the banner never flashes for someone who already chose.
  const consent = useSyncExternalStore(subscribe, readConsent, () => undefined);
  const privatePage = isPrivate(pathname);

  return (
    <>
      <Analytics
        beforeSend={(event) =>
          isPrivate(new URL(event.url).pathname) ? null : event
        }
      />
      {/* ponytail: GA is skipped only when a private page is the entry page; a later client hop into one is still seen. */}
      {consent === "granted" && !privatePage && (
        <>
          <Script
            src={`https://www.googletagmanager.com/gtag/js?id=${GA_ID}`}
            strategy="afterInteractive"
          />
          <Script id="ga" strategy="afterInteractive">
            {`window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}gtag('js',new Date());gtag('config','${GA_ID}');`}
          </Script>
        </>
      )}
      {consent === null &&
        !privatePage &&
        !pathname.startsWith("/student/mocks/") && (
          <div
            role="region"
            aria-label="Cookies"
            className="fixed inset-x-4 bottom-4 z-50 mx-auto flex max-w-xl flex-wrap items-center gap-x-6 gap-y-3 rounded-xl border border-line bg-surface p-4 text-sm text-ink shadow-xl print:hidden"
          >
            <p className="min-w-0 flex-1 basis-56">
              We use Google Analytics cookies to see which pages help.{" "}
              <Link
                href="/privacy"
                className="text-quant underline-offset-2 underline decoration-ink/30 hover:decoration-current"
              >
                Privacy
              </Link>
            </p>
            <div className="flex gap-3">
              <button
                type="button"
                onClick={() => saveConsent("denied")}
                className={`h-9 rounded-btn px-4 text-xs font-semibold ${RAISED_PLAIN}`}
              >
                Decline
              </button>
              <button
                type="button"
                onClick={() => saveConsent("granted")}
                className={`h-9 rounded-btn px-4 text-xs font-semibold ${RAISED_PLAIN}`}
              >
                Accept
              </button>
            </div>
          </div>
        )}
    </>
  );
}

/** Footer link that brings the cookie banner back so a visitor can change their choice. */
export function CookieSettingsButton() {
  return (
    <button
      type="button"
      onClick={() => saveConsent(null)}
      className="text-muted transition-colors hover:text-ink"
    >
      Cookies
    </button>
  );
}
