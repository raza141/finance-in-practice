"use client";

import { ListOrdered, Moon, PictureInPicture2, Sun, X } from "lucide-react";
import { useEffect, useRef, useState, useSyncExternalStore, type KeyboardEvent } from "react";
import { createPortal } from "react-dom";

import { Logo } from "@/core/components/layout/Logo";

import { Keypad } from "../services/Keypad";
import { CalcDisplay } from "./CalcDisplay";
import { CalcKeypad } from "./CalcKeypad";
import { KeystrokeTape } from "./KeystrokeTape";
import { useCalculator } from "./useCalculator";
import { usePopOut } from "./usePopOut";

const THEME_KEY = "fip-calc-theme";
const themeListeners = new Set<() => void>();

/** Light or dark for the calculator alone, kept on the device and shared by every open calculator. */
function useCalcTheme() {
  const light = useSyncExternalStore(
    (listener) => {
      themeListeners.add(listener);
      window.addEventListener("storage", listener);
      return () => {
        themeListeners.delete(listener);
        window.removeEventListener("storage", listener);
      };
    },
    () => {
      try {
        return localStorage.getItem(THEME_KEY) === "light";
      } catch {
        return false;
      }
    },
    () => false,
  );
  const toggle = () => {
    try {
      localStorage.setItem(THEME_KEY, light ? "dark" : "light");
    } catch {
      // Not remembered on this device.
    }
    themeListeners.forEach((l) => l());
  };
  return [light, toggle] as const;
}

export type CalculatorMode = "full" | "panel" | "compact";

const QUIET = "inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-sm font-semibold text-muted transition-colors hover:bg-ink/5 hover:text-ink focus-visible:outline-2 focus-visible:outline-quant";

/**
 * The calculator in one of three sizes: the full page (keypad beside the tape), the mock panel (stacked)
 * and compact (the floating window; tape on demand). One state for all of them (useCalculator).
 */
export function FinancialCalculator({ mode, onClose, autoFocus = false }: { mode: CalculatorMode; onClose?: () => void; autoFocus?: boolean }) {
  const calc = useCalculator();
  const pop = usePopOut();
  // Panels are short: the history opens on demand; the full page always shows it.
  const [tapeOpen, setTapeOpen] = useState(mode === "full");
  // The floating window is small: it opens with the tape folded away.
  const [floatTape, setFloatTape] = useState(false);

  if (pop.target) {
    return (
      <>
        <div className="flex items-center gap-3 rounded-xl border border-line bg-canvas px-4 py-3">
          <PictureInPicture2 aria-hidden className="size-4 text-muted" />
          <span className="text-sm font-semibold">Calculator is floating</span>
          <button type="button" onClick={pop.close} className={`${QUIET} ml-auto`}>
            Bring back
          </button>
        </div>
        {createPortal(
          <div className="flex min-h-dvh flex-col p-2">
            <Body
              calc={calc}
              mode="compact"
              tapeOpen={floatTape}
              setTapeOpen={setFloatTape}
              autoFocus
              brand={
                <a href="https://financeinpractice.me" target="_blank" rel="noopener" aria-label="Finance in Practice website" className="rounded px-1 focus-visible:outline-2 focus-visible:outline-quant">
                  <Logo height={22} />
                </a>
              }
            />
          </div>,
          pop.target,
        )}
      </>
    );
  }

  return <Body calc={calc} mode={mode} tapeOpen={tapeOpen} setTapeOpen={setTapeOpen} onFloat={pop.open} onClose={onClose} autoFocus={autoFocus} />;
}

function Body({
  calc,
  mode,
  tapeOpen,
  setTapeOpen,
  onFloat,
  onClose,
  autoFocus,
  brand,
}: {
  calc: ReturnType<typeof useCalculator>;
  mode: CalculatorMode;
  tapeOpen: boolean;
  setTapeOpen: (open: boolean) => void;
  onFloat?: () => void;
  onClose?: () => void;
  autoFocus?: boolean;
  brand?: React.ReactNode;
}) {
  const root = useRef<HTMLDivElement>(null);
  const { view, press, run, machine, clearTape } = calc;
  const [light, toggleLight] = useCalcTheme();

  useEffect(() => {
    if (autoFocus) root.current?.focus({ preventScroll: true });
  }, [autoFocus]);

  // Keys typed anywhere inside the calculator drive it; nothing leaks to the page (the mock's ← → stay put).
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const target = e.target as HTMLElement;
    if (target.closest("input, textarea")) return;
    // Enter on a toolbar button presses that button; on a calculator key it means = / ENTER.
    if (e.key === "Enter" && target.tagName === "BUTTON" && !target.closest("[data-keypad]")) return;
    if (e.key === "Delete") {
      e.preventDefault();
      e.stopPropagation();
      clearTape();
      return;
    }
    const id = Keypad.fromKeyboard(e.key, machine.state.ws !== null);
    if (!id) return;
    e.preventDefault();
    e.stopPropagation();
    press(id);
  };

  // Examples on the full page only: in a mock they would read as a hint.
  const tape = <KeystrokeTape lines={machine.state.tape} text={machine.tapeText()} onClear={clearTape} onExample={mode === "full" ? run : undefined} />;
  const keys = (
    <div data-keypad>
      <CalcKeypad onKey={press} second={view.flags.second} compact={mode !== "full"} />
    </div>
  );

  return (
    <div
      ref={root}
      tabIndex={-1}
      data-calc
      data-theme={light ? "light" : undefined}
      onKeyDown={onKeyDown}
      // Light: the box takes the light canvas, edge to edge inside a panel.
      className={`flex min-h-0 flex-col gap-3 text-ink outline-none ${light ? `rounded-2xl bg-canvas p-3 ${mode === "full" ? "" : "-m-3"}` : ""}`}
      aria-label="Financial calculator"
      role="group"
    >
      <div className="flex items-center gap-1">
        {brand}
        <h2 className={`font-semibold ${mode === "panel" ? "text-sm" : "sr-only"}`}>Calculator</h2>
        <div className="ml-auto flex items-center gap-1">
          {mode !== "full" && (
            <button type="button" onClick={() => setTapeOpen(!tapeOpen)} aria-pressed={tapeOpen} aria-label="Keystrokes" title="Keystrokes" className={QUIET}>
              <ListOrdered aria-hidden className="size-4" />
            </button>
          )}
          {/* Panels are narrow: icons alone there, each named in its tooltip (not Float: its window opens under the
              pointer, and the tooltip would stay stuck on the page). */}
          <button type="button" onClick={toggleLight} aria-label={light ? "Dark calculator" : "Light calculator"} title={light ? "Dark" : "Light"} className={QUIET}>
            {light ? <Moon aria-hidden className="size-4" /> : <Sun aria-hidden className="size-4" />}
            {mode === "full" && (light ? "Dark" : "Light")}
          </button>
          {onFloat && (
            <button type="button" onClick={onFloat} aria-label="Float" className={`${QUIET} pointer-coarse:hidden`}>
              <PictureInPicture2 aria-hidden className="size-4" />
              {mode === "full" && "Float"}
            </button>
          )}
          {onClose && (
            <button type="button" onClick={onClose} aria-label="Hide calculator" className={QUIET}>
              <X aria-hidden className="size-4" />
            </button>
          )}
        </div>
      </div>
      {mode === "full" ? (
        <div className="grid gap-6 lg:grid-cols-[24rem_minmax(0,1fr)]">
          <div className="flex flex-col gap-4">
            <CalcDisplay view={view} />
            {keys}
          </div>
          <div className="flex min-h-80 flex-col lg:max-h-[42rem]">{tape}</div>
        </div>
      ) : (
        <>
          <CalcDisplay view={view} registers={mode === "panel" || !tapeOpen} />
          {keys}
          {tapeOpen && <div className="flex max-h-56 min-h-0 flex-col">{tape}</div>}
        </>
      )}
    </div>
  );
}
