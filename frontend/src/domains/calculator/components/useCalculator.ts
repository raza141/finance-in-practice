"use client";

import { useCallback, useMemo, useSyncExternalStore } from "react";

import { CalculatorMachine } from "../services/CalculatorMachine";

const KEY = "fip-calc";

/**
 * The saved calculator, as a string, shared by every calculator on the page. localStorage is best effort:
 * with storage blocked the calculator still works for the visit.
 */
class SavedCalculator {
  private static value: string | null = null;
  private static loaded = false;
  private static readonly listeners = new Set<() => void>();

  static read = (): string | null => {
    if (!SavedCalculator.loaded) {
      SavedCalculator.loaded = true;
      try {
        SavedCalculator.value = localStorage.getItem(KEY);
      } catch {
        SavedCalculator.value = null;
      }
    }
    return SavedCalculator.value;
  };

  static write(next: string): void {
    SavedCalculator.value = next;
    try {
      localStorage.setItem(KEY, next);
    } catch {
      // Private mode or full storage: keep it for this visit only.
    }
    SavedCalculator.listeners.forEach((l) => l());
  }

  /** Other tabs (and the Safari popup) write the same key; follow them. */
  static subscribe = (listener: () => void): (() => void) => {
    const onStorage = (e: StorageEvent) => {
      if (e.key !== KEY) return;
      SavedCalculator.value = e.newValue;
      listener();
    };
    SavedCalculator.listeners.add(listener);
    window.addEventListener("storage", onStorage);
    return () => {
      SavedCalculator.listeners.delete(listener);
      window.removeEventListener("storage", onStorage);
    };
  };
}

function parse(saved: string | null): unknown {
  try {
    return JSON.parse(saved ?? "null");
  } catch {
    return null;
  }
}

/** One calculator whose work stays on the device: the full page, the mock panel and the floating window share it. */
export function useCalculator() {
  const saved = useSyncExternalStore(SavedCalculator.subscribe, SavedCalculator.read, () => null);
  const machine = useMemo(() => new CalculatorMachine(parse(saved)), [saved]);

  const press = useCallback(
    (id: string) => {
      machine.press(id);
      SavedCalculator.write(JSON.stringify(machine.state));
    },
    [machine],
  );

  const clearTape = useCallback(() => {
    machine.clearTape();
    SavedCalculator.write(JSON.stringify(machine.state));
  }, [machine]);

  const run = useCallback(
    (keys: string) => {
      machine.pressAll(keys);
      SavedCalculator.write(JSON.stringify(machine.state));
    },
    [machine],
  );

  return { machine, view: machine.view(), press, run, clearTape };
}
