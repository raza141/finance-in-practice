"use client";

import {
  AArrowDown,
  AArrowUp,
  ArrowDown,
  PanelRightClose,
  PanelRightOpen,
  Palette,
} from "lucide-react";
import {
  type ReactNode,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";

import { Inline } from "@/domains/journal/components/RichText";
import { LAST_KEY, LOOK_KEY, PORTAL_THEME_KEY } from "./readingLook";

/** The reader's look on this device: page colour, text size (px), and contents hidden (focus). */
type Look = {
  theme: "paper" | "sepia" | "dark";
  size: number;
  focus?: boolean;
};
const PLACE_KEY = "fip-notes-place";
const SIZES = [16, 18, 20, 22];
const THEMES: { id: Look["theme"]; label: string }[] = [
  { id: "paper", label: "Paper" },
  { id: "sepia", label: "Sepia" },
  { id: "dark", label: "Dark" },
];
export type Section = { id: string; text: string; top: boolean };

/** Runs before the reader paints (inlined by the page), so a saved Sepia or Dark never flashes Paper first. */

function readJson<T>(key: string, fallback: T): T {
  try {
    return { ...fallback, ...JSON.parse(localStorage.getItem(key) ?? "{}") };
  } catch {
    return fallback;
  }
}

/** A localStorage value as a string (stable for React), re-read when this tab changes it. */
function useStored(key: string): string | null {
  return useSyncExternalStore(
    (on) => {
      window.addEventListener("fip-stored", on);
      return () => window.removeEventListener("fip-stored", on);
    },
    () => localStorage.getItem(key),
    () => null,
  );
}

// Paper, or Dark when the student keeps the portal dark: no bright page after a dark portal. Read on the device only.
const DEFAULT_LOOK: Look = { theme: "paper", size: 18 };
const defaultLook = (): Look => ({ ...DEFAULT_LOOK, theme: localStorage.getItem(PORTAL_THEME_KEY) === "dark" ? "dark" : "paper" });

/** Remembers this reading as the one to continue from Home. */
export function RememberReading({ id, n, title }: { id: string; n: number; title: string }) {
  useEffect(() => localStorage.setItem(LAST_KEY, JSON.stringify({ id, n, title })), [id, n, title]);
  return null;
}

const TOOL =
  "grid size-11 sm:size-9 place-items-center rounded-md text-muted hover:bg-ink/5 hover:text-ink disabled:opacity-35 disabled:hover:bg-transparent";

function paint(look: Look) {
  const el = document.getElementById("reading");
  if (!el) return;
  el.dataset.reading = look.theme;
  el.style.setProperty("--reading-size", `${look.size}px`);
  if (look.focus) el.dataset.focus = "";
  else delete el.dataset.focus;
}

/** The reading tools: text size −/+, page colour, and contents shown or hidden (contents: the page has a contents list). Kept on this device. */
export function ReadingTools({
  children,
  contents = true,
}: {
  children?: ReactNode;
  contents?: boolean;
}) {
  const stored = useStored(LOOK_KEY);
  const portal = useStored(PORTAL_THEME_KEY);
  const look: Look = stored ? readJson(LOOK_KEY, defaultLook()) : { ...DEFAULT_LOOK, theme: portal === "dark" ? "dark" : "paper" };
  // The prepaint script only runs on a full load; arriving by an in-app link needs the saved look applied here.
  useEffect(() => paint({ ...defaultLook(), ...readJson<Partial<Look>>(LOOK_KEY, {}) }), []);
  const colours = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const close = (e: PointerEvent) => {
      if (!colours.current?.contains(e.target as Node))
        colours.current?.removeAttribute("open");
    };
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, []);
  function apply(change: Partial<Look>) {
    const next = { ...defaultLook(), ...readJson<Partial<Look>>(LOOK_KEY, {}), ...change };
    localStorage.setItem(LOOK_KEY, JSON.stringify(next));
    window.dispatchEvent(new Event("fip-stored"));
    paint(next);
  }
  const at = SIZES.indexOf(look.size);
  const Contents = look.focus ? PanelRightOpen : PanelRightClose;
  return (
    <div
      role="toolbar"
      aria-label="Reading"
      className="flex items-center gap-0.5"
    >
      <button
        type="button"
        title="Smaller text"
        aria-label="Smaller text"
        disabled={at <= 0}
        onClick={() => apply({ size: SIZES[at - 1] })}
        className={TOOL}
      >
        <AArrowDown aria-hidden strokeWidth={1.75} className="size-5" />
      </button>
      <button
        type="button"
        title="Larger text"
        aria-label="Larger text"
        disabled={at >= SIZES.length - 1}
        onClick={() => apply({ size: SIZES[at + 1] })}
        className={TOOL}
      >
        <AArrowUp aria-hidden strokeWidth={1.75} className="size-5" />
      </button>
      <details ref={colours} className="relative">
        <summary
          title="Page colour"
          aria-label="Page colour"
          className={`${TOOL} cursor-pointer list-none [&::-webkit-details-marker]:hidden`}
        >
          <Palette aria-hidden strokeWidth={1.75} className="size-5" />
        </summary>
        <div
          role="radiogroup"
          aria-label="Page colour"
          className="absolute right-0 z-20 mt-2 grid w-56 grid-cols-3 gap-1.5 rounded-xl border border-line bg-surface p-2 shadow-lg"
        >
          {THEMES.map((t) => (
            <button
              key={t.id}
              type="button"
              role="radio"
              aria-checked={look.theme === t.id}
              onClick={() => {
                apply({ theme: t.id });
                colours.current?.removeAttribute("open");
              }}
              className={`h-11 sm:h-9 rounded-md border text-sm ${look.theme === t.id ? "border-ink font-semibold" : "border-line hover:border-muted"}`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </details>
      {contents && (
        <button
          type="button"
          title={look.focus ? "Show contents" : "Hide contents"}
          aria-label={look.focus ? "Show contents" : "Hide contents"}
          aria-pressed={!!look.focus}
          onClick={() => apply({ focus: !look.focus })}
          className={`${TOOL} hidden lg:grid`}
        >
          <Contents aria-hidden strokeWidth={1.75} className="size-5" />
        </button>
      )}
      {children && <span aria-hidden className="mx-1.5 h-5 w-px bg-line" />}
      {children}
    </div>
  );
}

/** The heading the reader has scrolled past last, kept per reading on this device. */
function useCurrentSection(
  sections: readonly Section[],
  readingId: string,
): string | null {
  const [current, setCurrent] = useState<string | null>(null);
  useEffect(() => {
    let frame = 0;
    const onScroll = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        let id: string | null = null;
        for (const s of sections) {
          const el = document.getElementById(s.id);
          if (el && el.getBoundingClientRect().top < 140) id = s.id;
        }
        setCurrent(id);
        if (id && window.scrollY > 400)
          localStorage.setItem(
            PLACE_KEY,
            JSON.stringify({ ...readJson(PLACE_KEY, {}), [readingId]: id }),
          );
      });
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", onScroll);
    };
  }, [sections, readingId]);
  return current;
}

/** The contents, the section in view marked as the student scrolls. */
export function NotesContents({
  sections,
  readingId,
}: {
  sections: readonly Section[];
  readingId: string;
}) {
  const current = useCurrentSection(sections, readingId);
  return (
    <ol className="grid gap-0.5 text-sm">
      {sections.map((s) => (
        <li key={s.id}>
          <a
            href={`#${s.id}`}
            aria-current={current === s.id ? "location" : undefined}
            className={`block border-l-2 py-1.5 pr-2 ${s.top ? "mt-3 pl-3 font-semibold text-ink" : "pl-5 text-muted hover:text-ink"} ${current === s.id ? "border-ink font-semibold text-ink" : "border-transparent"}`}
          >
            <Inline text={s.text} />
          </a>
        </li>
      ))}
    </ol>
  );
}

/** "Continue at …": where the student left this reading last time on this device. */
export function ContinueReading({
  sections,
  readingId,
  className,
}: {
  sections: readonly Section[];
  readingId: string;
  className: string;
}) {
  // Read once per page: the scroll keeps saving the place, which must not move this link while reading.
  const [saved] = useState(() =>
    typeof window === "undefined"
      ? null
      : readJson<Record<string, string>>(PLACE_KEY, {})[readingId],
  );
  const hydrated = useStored(PLACE_KEY) !== null;
  const [gone, setGone] = useState(false);
  const at =
    hydrated && !gone ? sections.find((s) => s.id === saved) : undefined;
  if (!at || sections.indexOf(at) < 2) return null; // the opening Class and its first heading are the top of the page already
  return (
    <a href={`#${at.id}`} onClick={() => setGone(true)} className={className}>
      <ArrowDown aria-hidden strokeWidth={1.75} className="size-4" />
      <span>
        Continue at <Inline text={at.text} />
      </span>
    </a>
  );
}

/** Printed notes keep every answer: folded ones open for the print and close again after. */
export function OpenAnswersForPrint() {
  useEffect(() => {
    let opened: HTMLDetailsElement[] = [];
    const before = () => {
      opened = [
        ...document.querySelectorAll<HTMLDetailsElement>(
          "details.notes-answer:not([open])",
        ),
      ];
      opened.forEach((d) => (d.open = true));
    };
    const after = () => opened.forEach((d) => (d.open = false));
    window.addEventListener("beforeprint", before);
    window.addEventListener("afterprint", after);
    return () => {
      window.removeEventListener("beforeprint", before);
      window.removeEventListener("afterprint", after);
    };
  }, []);
  return null;
}
