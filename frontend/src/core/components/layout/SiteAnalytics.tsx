"use client";

import { Analytics } from "@vercel/analytics/next";
import { usePathname } from "next/navigation";
import Script from "next/script";

const GA_ID = "G-H43HNXYLXY";

/** Admin pages and private invoice links (their URLs carry an access token) never reach analytics. */
const isPrivate = (pathname: string) => pathname.startsWith("/admin") || pathname.startsWith("/invoice/");

/** Vercel Web Analytics + Google Analytics 4, minus private pages. */
export function SiteAnalytics() {
  const pathname = usePathname() ?? "";
  return (
    <>
      <Analytics beforeSend={(event) => (isPrivate(new URL(event.url).pathname) ? null : event)} />
      {/* ponytail: GA is skipped only when a private page is the entry page; a later client hop into one is still seen. */}
      {!isPrivate(pathname) && (
        <>
          <Script src={`https://www.googletagmanager.com/gtag/js?id=${GA_ID}`} strategy="afterInteractive" />
          <Script id="ga" strategy="afterInteractive">
            {`window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}gtag('js',new Date());gtag('config','${GA_ID}');`}
          </Script>
        </>
      )}
    </>
  );
}
