"use client";

import { useId, useRef, type ReactNode } from "react";

/** A button that opens its form in a native dialog, like the study calendar's. The children can be server-rendered. */
export function StudyDialog({ label, title, buttonClass, children }: { label: string; title: string; buttonClass: string; children: ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useId();
  return (
    <>
      <button type="button" onClick={() => dialog.current?.showModal()} className={`${buttonClass} min-h-11`}>
        {label}
      </button>
      <dialog
        ref={dialog}
        aria-labelledby={heading}
        onClick={(e) => e.target === dialog.current && dialog.current?.close()}
        className="m-auto max-h-[90dvh] w-[min(40rem,calc(100vw-2rem))] overflow-y-auto rounded-2xl border border-line bg-canvas p-0 text-ink backdrop:bg-black/60"
      >
        <div className="grid gap-5 p-5 sm:p-6">
          <h3 id={heading} className="text-xl font-normal italic">
            {title}
          </h3>
          {children}
          <button type="button" onClick={() => dialog.current?.close()} className="justify-self-end text-sm text-muted hover:text-ink">
            Close
          </button>
        </div>
      </dialog>
    </>
  );
}
