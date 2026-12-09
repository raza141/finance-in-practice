"use client";

import { Maximize2, Minimize2, Minus, Pause, PictureInPicture2, Play, Plus, Square } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

import { usePopOut } from "@/domains/calculator";

import { BUTTON, JOIN_BUTTON } from "@/domains/students/components/buttons";

import { StudyGoalContract } from "../services/StudyGoalContract";
import { StudyTimerClock as C, type TimerState } from "../services/StudyTimerClock";
import type { StudyKind } from "../types";
import { StudyLogForm } from "./StudyForms";

interface StudyTimerProps {
  /** Per student, so two students on one device never share a session. */
  storageKey: string;
  /** Minutes already logged today. */
  loggedToday: number;
  /** Today's goal before any change: what's left of their hours a day. */
  defaultTarget: number;
  today: string;
  startedOn: string;
  modules: readonly string[];
}

/** The session saved on this device; the syllabus's Start writes one here too. */
export const readTimer = (key: string): TimerState | null => {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as TimerState) : null;
  } catch {
    return null;
  }
};
export const writeTimer = (key: string, state: TimerState | null) => {
  try {
    if (state) localStorage.setItem(key, JSON.stringify(state));
    else localStorage.removeItem(key);
  } catch {
    // Private mode: the timer still runs for this page.
  }
};

/**
 * Start, pause and finish a study session against today's goal, then log it with the usual form (so the streak rules
 * stay one place). Plain tabular digits, no flip animation: a timer is glanced at, not watched. Never pauses on its own
 * except at the log's 8-hour cap and after 3 hours without a word ("Still studying?").
 */
export function StudyTimer({ storageKey, loggedToday, defaultTarget, today, startedOn, modules }: StudyTimerProps) {
  const [state, setState] = useState<TimerState | null>(null);
  const [target, setTarget] = useState(defaultTarget);
  const [now, setNow] = useState(() => Date.now());
  const dialog = useRef<HTMLDialogElement>(null);
  const [finishMin, setFinishMin] = useState<number | null>(null);
  const [discarding, setDiscarding] = useState(false);
  /** Picked before starting (both optional): fills in the log form at the end. */
  const [pick, setPick] = useState<{ kind: StudyKind | null; topic: string | null }>({ kind: null, topic: null });
  const [focus, setFocus] = useState(false);
  // A small always-on-top window, so the clock stays in sight over a PDF or another app.
  const pop = usePopOut({ width: 300, height: 340, name: "fip-timer", title: "Study timer · Finance in Practice" });

  // The session lives on the device: load it after mount, and follow other tabs (Home and Plan both show it).
  useEffect(() => {
    const load = () => {
      const saved = readTimer(storageKey);
      setState(saved);
      if (saved) setTarget(saved.targetMin);
    };
    load();
    const onStorage = (e: StorageEvent) => e.key === storageKey && load();
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, [storageKey]);

  const running = state !== null && state.pausedAt === null;
  const save = useCallback(
    (next: TimerState | null) => {
      setState(next);
      writeTimer(storageKey, next);
      setNow(Date.now());
    },
    [storageKey],
  );

  // Focus view: the whole screen for the clock. Browser full screen where it exists (not iPhone Safari), a full-window cover always.
  const enterFocus = () => {
    setFocus(true);
    document.documentElement.requestFullscreen?.().catch(() => {});
  };
  const exitFocus = useCallback(() => {
    setFocus(false);
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
  }, []);
  useEffect(() => {
    if (!focus) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && exitFocus();
    // Esc in browser full screen leaves it without a keydown: follow it out.
    const onChange = () => !document.fullscreenElement && setFocus(false);
    window.addEventListener("keydown", onKey);
    document.addEventListener("fullscreenchange", onChange);
    return () => {
      window.removeEventListener("keydown", onKey);
      document.removeEventListener("fullscreenchange", onChange);
    };
  }, [focus, exitFocus]);

  // One tick a second while running; at the cap the clock stops itself (a session never counts more than a day can hold).
  useEffect(() => {
    if (!state || state.pausedAt !== null) return;
    const id = window.setInterval(() => {
      const t = Date.now();
      if (C.capped(state, t)) save(C.pause(state, state.startedAt + state.pausedMs + C.CAP_MS));
      else setNow(t);
    }, 1000);
    return () => window.clearInterval(id);
  }, [state, save]);

  const elapsed = state ? C.elapsedMs(state, now) : 0;
  const sessionMin = elapsed / 60_000;
  const goal = Math.max(target, 1);
  const doneMin = loggedToday + sessionMin;
  const reached = sessionMin >= target;
  // The bar's scale: today's goal, stretched if they've gone past it.
  const dayGoal = loggedToday + goal;
  const scale = Math.max(dayGoal, doneMin);
  const pct = (min: number) => `${Math.min(100, (min / scale) * 100)}%`;

  const changeTarget = (step: number) => {
    const next = C.clampTarget(target + step);
    setTarget(next);
    if (state) save({ ...state, targetMin: next });
  };

  const finish = () => {
    if (!state) return;
    exitFocus();
    window.focus();
    const paused = C.pause(state, Date.now());
    save(paused);
    setFinishMin(C.minutes(paused, Date.now()));
    dialog.current?.showModal();
  };

  const onLogged = useCallback(() => {
    save(null);
    setPick({ kind: null, topic: null });
    setFinishMin(null);
    setTarget(defaultTarget);
    window.setTimeout(() => dialog.current?.close(), 1200);
  }, [save, defaultTarget]);

  const status = !state ? "Ready" : state.pausedAt !== null ? (C.capped(state, now) ? "Stopped at 8 hours" : "Paused") : "Studying";
  const reading = state?.readingId?.split(".")[2];
  const what = state ? [state.topic, reading && `Reading ${reading}`, state.kind && StudyGoalContract.KIND_LABEL[state.kind]].filter(Boolean).join(" · ") : "";
  const SELECT = "h-10 min-w-0 rounded-lg border border-line bg-surface-raised px-3 text-sm text-ink";

  const buttons = (
    <div className="flex flex-wrap gap-2">
      {!state && (
        <button type="button" onClick={() => save(C.start(Date.now(), target, pick))} className={`${JOIN_BUTTON} h-11 px-5 text-sm`}>
          <Play aria-hidden className="size-4" />
          Start studying
        </button>
      )}
      {state && running && (
        <button type="button" onClick={() => save(C.pause(state, Date.now()))} className={`${BUTTON} h-11 px-4 text-sm`}>
          <Pause aria-hidden className="size-4" />
          Pause
        </button>
      )}
      {state && !running && !C.capped(state, now) && (
        <button type="button" onClick={() => save(C.resume(state, Date.now()))} className={`${JOIN_BUTTON} h-11 px-4 text-sm`}>
          <Play aria-hidden className="size-4" />
          Resume
        </button>
      )}
      {state && (
        <button type="button" onClick={finish} className={`${BUTTON} h-11 px-4 text-sm`}>
          <Square aria-hidden className="size-4" />
          Finish
        </button>
      )}
      {!pop.target && (
        <button type="button" onClick={() => void pop.open()} className={`${BUTTON} h-11 px-4 text-sm`}>
          <PictureInPicture2 aria-hidden className="size-4" />
          Float
        </button>
      )}
      {state && (
        <button type="button" onClick={focus ? exitFocus : enterFocus} className={`${BUTTON} h-11 px-4 text-sm`}>
          {focus ? <Minimize2 aria-hidden className="size-4" /> : <Maximize2 aria-hidden className="size-4" />}
          {focus ? "Exit focus" : "Focus"}
        </button>
      )}
    </div>
  );

  // Today in one bar: logged earlier, this session live, and (once passed) a marker at today's goal.
  const bar = (
    <div>
      <div
        className="relative h-3 overflow-hidden rounded-full bg-line"
        role="img"
        aria-label={`${C.span(Math.round(doneMin))} studied today of ${C.span(Math.round(dayGoal))}`}
      >
        <div className="absolute inset-y-0 left-0 bg-ink/35" style={{ width: pct(loggedToday) }} />
        <div
          className={`absolute inset-y-0 transition-[width] duration-700 ease-out motion-reduce:transition-none ${reached ? "bg-emerald-400" : "bg-quant"}`}
          style={{ left: pct(loggedToday), width: pct(sessionMin) }}
        />
        {doneMin > dayGoal && <span aria-hidden className="absolute inset-y-0 w-0.5 bg-ink" style={{ left: `calc(${pct(dayGoal)} - 1px)` }} />}
      </div>
      <p className="mt-2 flex flex-wrap justify-between gap-x-4 gap-y-1 text-sm tabular-nums">
        <span className="text-muted">
          {C.span(Math.round(doneMin))} today{loggedToday > 0 && state ? ` (${C.span(Math.round(loggedToday))} logged earlier)` : ""}
        </span>
        <span className={reached ? "text-emerald-300" : "text-muted"}>
          {reached ? "Session goal reached" : `${C.span(Math.max(1, Math.ceil(target - sessionMin)))} to go`}
        </span>
      </p>
    </div>
  );

  return (
    <section aria-labelledby="timer-heading" className="rounded-2xl border border-line bg-surface p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="timer-heading" className="text-sm text-muted">
          Study timer · <span className={running ? "text-ink" : ""}>{status}</span>
        </h2>
        <div className="flex items-center gap-2 text-sm" role="group" aria-label="Session goal">
          <span className="text-muted">Goal</span>
          <button type="button" onClick={() => changeTarget(-C.STEP_MIN)} aria-label="15 minutes less" className={`${BUTTON} size-9 px-0`}>
            <Minus aria-hidden strokeWidth={2.25} className="size-5 shrink-0" />
          </button>
          <span className="min-w-20 text-center tabular-nums text-ink">{C.span(target)}</span>
          <button type="button" onClick={() => changeTarget(C.STEP_MIN)} aria-label="15 minutes more" className={`${BUTTON} size-9 px-0`}>
            <Plus aria-hidden strokeWidth={2.25} className="size-5 shrink-0" />
          </button>
        </div>
      </div>

      {/* Optional, before starting: what they'll study, to fill in the log at the end. */}
      {!state && (
        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
          <label className="grid gap-1 text-xs text-muted">
            Module
            <select value={pick.topic ?? ""} onChange={(e) => setPick((p) => ({ ...p, topic: e.target.value || null }))} className={SELECT}>
              <option value="">Choose later</option>
              {modules.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
          </label>
          <label className="grid gap-1 text-xs text-muted">
            Type
            <select value={pick.kind ?? ""} onChange={(e) => setPick((p) => ({ ...p, kind: (e.target.value || null) as StudyKind | null }))} className={SELECT}>
              <option value="">Choose later</option>
              {StudyGoalContract.KINDS.map((k) => (
                <option key={k} value={k}>
                  {StudyGoalContract.KIND_LABEL[k]}
                </option>
              ))}
            </select>
          </label>
        </div>
      )}
      {state && what && <p className="mt-3 text-sm text-ink">{what}</p>}

      <div className="mt-4 flex flex-wrap items-end justify-between gap-4">
        <p role="timer" aria-live="off" className="text-5xl font-semibold tabular-nums text-ink">
          {C.clock(elapsed)}
        </p>
        {buttons}
      </div>

      <div className="mt-4">{bar}</div>

      {state && C.needsCheckIn(state, now) && (
        <div role="status" className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-gold/50 p-3 text-sm">
          <span>Still studying? It&rsquo;s been 3 hours without a pause.</span>
          <span className="flex gap-2">
            <button type="button" onClick={() => save({ ...state, confirmedAt: Date.now() })} className={JOIN_BUTTON}>
              Yes, keep going
            </button>
            <button type="button" onClick={() => save(C.pause(state, Date.now()))} className={BUTTON}>
              Pause
            </button>
          </span>
        </div>
      )}

      {focus && state && (
        <div role="dialog" aria-modal="true" aria-label="Focus" className="fixed inset-0 z-50 grid place-items-center overflow-y-auto bg-canvas p-6">
          <div className="grid w-full max-w-2xl justify-items-center gap-8 text-center">
            <p className="text-sm text-muted">
              {status}
              {what && <span className="text-ink"> · {what}</span>}
            </p>
            <p role="timer" aria-live="off" className="text-7xl font-semibold tabular-nums text-ink sm:text-9xl">
              {C.clock(elapsed)}
            </p>
            <div className="w-full text-left">{bar}</div>
            {buttons}
          </div>
        </div>
      )}

      {pop.target &&
        createPortal(
          <div className="grid min-h-dvh content-center gap-3 p-4 text-center">
            <p className="flex items-center justify-center gap-2 text-sm">
              <span aria-hidden className={`size-2.5 rounded-full ${running ? "bg-emerald-400" : "bg-gold"}`} />
              <span className={running ? "text-ink" : "text-gold"}>{status}</span>
              {state && C.breakDue(state, now) && <span className="font-semibold text-gold">· Break due</span>}
            </p>
            <p role="timer" aria-live="off" className="text-5xl font-semibold tabular-nums text-ink">
              {C.clock(elapsed)}
            </p>
            {what && <p className="truncate text-xs text-muted">{what}</p>}
            {bar}
            <div className="flex justify-center gap-2">
              {state && running && (
                <button type="button" onClick={() => save(C.pause(state, Date.now()))} className={`${BUTTON} h-10 px-4 text-sm`}>
                  <Pause aria-hidden className="size-4" />
                  Pause
                </button>
              )}
              {state && !running && !C.capped(state, now) && (
                <button type="button" onClick={() => save(C.resume(state, Date.now()))} className={`${JOIN_BUTTON} h-10 px-4 text-sm`}>
                  <Play aria-hidden className="size-4" />
                  Resume
                </button>
              )}
              {state ? (
                <button type="button" onClick={() => (pop.close(), finish())} className={`${BUTTON} h-10 px-4 text-sm`}>
                  <Square aria-hidden className="size-4" />
                  Finish
                </button>
              ) : (
                <button type="button" onClick={() => save(C.start(Date.now(), target, pick))} className={`${JOIN_BUTTON} h-10 px-4 text-sm`}>
                  <Play aria-hidden className="size-4" />
                  Start studying
                </button>
              )}
            </div>
          </div>,
          pop.target,
        )}

      <dialog
        ref={dialog}
        aria-labelledby="timer-log-heading"
        onClick={(e) => e.target === dialog.current && dialog.current?.close()}
        className="m-auto max-h-[90dvh] w-[min(40rem,calc(100vw-2rem))] overflow-y-auto rounded-2xl border border-line bg-canvas p-0 text-ink backdrop:bg-black/60"
      >
        <div className="grid gap-5 p-5 sm:p-6">
          <h3 id="timer-log-heading" className="text-xl font-normal italic">
            Log this session
          </h3>
          {finishMin !== null && (
            <StudyLogForm
              today={today}
              startedOn={startedOn}
              modules={modules}
              readOnly={false}
              defaultMinutes={finishMin}
              defaultKind={state?.kind ?? undefined}
              defaultTopic={state?.topic ?? undefined}
              defaultReading={state?.readingId ?? undefined}
              onLogged={onLogged}
            />
          )}
          <div className="flex justify-between gap-3 text-sm">
            {/* Destructive, so it asks once (docs/brand.md §5). */}
            <button
              type="button"
              onClick={() => {
                if (!discarding) return setDiscarding(true);
                save(null);
                setFinishMin(null);
                setDiscarding(false);
                dialog.current?.close();
              }}
              className={discarding ? "font-semibold text-red-300" : "text-muted hover:text-red-300"}
            >
              {discarding ? "Yes, discard it" : "Discard session"}
            </button>
            <button type="button" onClick={() => (setDiscarding(false), dialog.current?.close())} className="text-muted hover:text-ink">
              Keep timing later
            </button>
          </div>
        </div>
      </dialog>
    </section>
  );
}
