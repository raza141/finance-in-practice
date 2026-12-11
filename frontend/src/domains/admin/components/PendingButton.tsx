"use client";

import { useFormStatus } from "react-dom";
import type { ReactNode } from "react";

/** Submit button that disables itself and shows progress while its form's action runs. */
export function PendingButton({
  children,
  pendingLabel,
  className = "",
  formAction,
}: {
  children: ReactNode;
  pendingLabel: ReactNode;
  className?: string;
  /** A different action for this button than its form's, so one form can submit two ways. */
  formAction?: (formData: FormData) => void | Promise<void>;
}) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" formAction={formAction} disabled={pending} aria-busy={pending} className={`${className} disabled:cursor-wait disabled:opacity-60`}>
      {pending ? pendingLabel : children}
    </button>
  );
}
