"use client";

import { useActionState } from "react";
import { useFormStatus } from "react-dom";
import type { FormState } from "@/lib/actions";
import { errorText } from "@/lib/user-error";

type Action = (state: FormState, formData: FormData) => Promise<FormState>;

export function SubmitButton({ children, className = "btn btn-primary", pendingText }: { children: React.ReactNode; className?: string; pendingText?: string }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" className={className} disabled={pending}>
      {pending ? pendingText ?? "Patientez…" : children}
    </button>
  );
}

/** Generic form wrapper around a server action that returns FormState. */
export function ActionForm({
  action,
  children,
  className,
  resetOnOk = false,
}: {
  action: Action;
  children: React.ReactNode;
  className?: string;
  resetOnOk?: boolean;
}) {
  const [state, formAction] = useActionState(async (prev: (FormState & { n?: number }) | undefined, fd: FormData) => {
    const res = await action(prev, fd);
    return res ? { ...res, n: (prev?.n ?? 0) + 1 } : res;
  }, undefined);
  return (
    <form
      action={formAction}
      className={className}
      key={resetOnOk && state?.ok ? `ok-${state.n}` : undefined}
    >
      {children}
      {state?.error && (
        <p role="alert" className="mt-2 rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">
          {state.error}
        </p>
      )}
      {state?.ok && state.ok !== "sent" && (
        <p role="status" className="mt-2 rounded-md bg-brand-soft px-3 py-2 text-sm text-brand">
          {state.ok}
        </p>
      )}
    </form>
  );
}

/** Button that runs a server action after a confirm() prompt. */
export function ConfirmAction({
  action,
  confirmText,
  children,
  className = "btn btn-danger",
}: {
  action: () => Promise<void>;
  confirmText: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <form
      action={async () => {
        try {
          await action();
        } catch (e) {
          if (e && typeof e === "object" && "digest" in e && String((e as { digest: string }).digest).startsWith("NEXT_REDIRECT")) throw e;
          alert(errorText(e, "Une erreur est survenue."));
        }
      }}
      onSubmit={(e) => {
        if (!confirm(confirmText)) e.preventDefault();
      }}
    >
      <SubmitButton className={className}>{children}</SubmitButton>
    </form>
  );
}
