"use client";

import { Moon, Palette, Sun } from "lucide-react";
import { usePathname } from "next/navigation";
import { useEffect } from "react";

/**
 * The mocks' light/dark switch (docs/brand.md §0). Only mock and topic-test pages (/student/mocks/…) ever go light;
 * the rest of the portal and the website stay dark.
 * The choice lives on the device; with none, the device's own setting decides.
 */
const KEY = "fip-theme";
/** The portal palette a student can pick (docs/brand.md §3): "oxford", or nothing for the house navy and gold. Portal pages only. */
const PALETTE_KEY = "fip-palette";
const inPortal = (pathname: string) => pathname === "/student" || pathname.startsWith("/student/");

/** Runs before first paint (root layout), so a light-theme student never sees a dark flash. Same rule as `apply`. */
export const THEME_PREPAINT = `(function(){try{var t=localStorage.getItem("${KEY}")||(matchMedia("(prefers-color-scheme: light)").matches?"light":"dark");if(location.pathname.indexOf("/student/mocks/")===0&&t==="light")document.documentElement.dataset.theme="light";var p=location.pathname;if((p==="/student"||p.indexOf("/student/")===0)&&localStorage.getItem("${PALETTE_KEY}")==="oxford")document.documentElement.dataset.palette="oxford"}catch(e){}})();`;

function apply(pathname: string) {
  const choice = localStorage.getItem(KEY) ?? (matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark");
  if (pathname.startsWith("/student/mocks/") && choice === "light") document.documentElement.dataset.theme = "light";
  else delete document.documentElement.dataset.theme;
  if (inPortal(pathname) && localStorage.getItem(PALETTE_KEY) === "oxford") document.documentElement.dataset.palette = "oxford";
  else delete document.documentElement.dataset.palette;
}

/** Keeps the theme and palette right on client-side navigation: leaving a mock turns it dark, leaving the portal drops Oxford. */
export function PortalThemeSync() {
  const pathname = usePathname();
  useEffect(() => apply(pathname), [pathname]);
  return null;
}

/** Sun/moon button: icons swap by CSS, so the server render never mismatches the device's choice. */
export function ThemeToggle({ className = "" }: { className?: string }) {
  const toggle = () => {
    localStorage.setItem(KEY, document.documentElement.dataset.theme === "light" ? "dark" : "light");
    apply(location.pathname);
  };
  return (
    <button
      type="button"
      onClick={toggle}
      className={`grid size-9 shrink-0 place-items-center rounded-btn text-muted transition-colors hover:bg-ink/5 hover:text-ink ${className}`}
    >
      <Sun aria-hidden className="size-5 light:hidden" />
      <Moon aria-hidden className="hidden size-5 light:block" />
      <span className="sr-only">Switch light or dark theme</span>
    </button>
  );
}

/** Me-menu item: switches the portal between the house colours (navy and gold) and Oxford (navy and burgundy). Saved on the device. */
export function PaletteToggle({ className = "" }: { className?: string }) {
  const toggle = () => {
    localStorage.setItem(PALETTE_KEY, document.documentElement.dataset.palette === "oxford" ? "house" : "oxford");
    apply(location.pathname);
  };
  return (
    <button type="button" onClick={toggle} className={className}>
      <Palette aria-hidden className="size-4 text-muted" />
      <span className="[[data-palette=oxford]_&]:hidden">Oxford colours</span>
      <span className="hidden [[data-palette=oxford]_&]:inline">House colours</span>
    </button>
  );
}
