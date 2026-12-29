"use client";

import { useActionState, useRef } from "react";
import { useFormStatus } from "react-dom";
import type { FormState } from "@/lib/actions";
import { errorText, isNextInternal } from "@/lib/user-error";
import { showToast } from "@/components/client/toast";
import { useFormMemory } from "@/components/client/form-memory";
import { guarded } from "@/components/client/use-safe-transition";

/**
 * React remet un formulaire à ses valeurs de départ après chaque action, même refusée (audit du 28/12/2026) : l'absence
 * d'un collègue était enregistrée pour soi-même, le choix « Aucune » redevenait « Toutes ». À poser en onReset sur tout
 * formulaire qui appelle une action ; pour le vider après un succès, changer sa clé.
 */
export const keepValues = (e: React.FormEvent<HTMLFormElement>) => e.preventDefault();

/** Formulaire à un bouton (Rejoindre, Monter, Connecter…) : une erreur s'affiche en message bref, la page reste en place. */
export function SafeForm({ action, children, className }: { action: (fd: FormData) => Promise<unknown>; children: React.ReactNode; className?: string }) {
  return (
    <form
      className={className}
      onReset={keepValues}
      action={async (fd) => {
        try {
          await action(fd);
        } catch (e) {
          if (isNextInternal(e)) throw e;
          showToast(errorText(e, "L’action n’a pas abouti. Vérifiez la connexion et réessayez."));
        }
      }}
    >
      {children}
    </form>
  );
}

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
  memory,
}: {
  action: Action;
  children: React.ReactNode;
  className?: string;
  resetOnOk?: boolean;
  /** Identifiant du formulaire, pour retrouver la saisie après un rechargement automatique (voir form-memory) */
  memory?: string;
}) {
  const ref = useRef<HTMLFormElement>(null);
  useFormMemory(ref, memory);
  // `done` : nombre de succès. Il ne change pas sur une erreur : la saisie reste (audit du 28/12/2026).
  const [state, formAction] = useActionState(
    guarded(
      async (prev: (FormState & { done?: number }) | undefined, fd: FormData) => {
        const res = await action(prev, fd);
        return res ? { ...res, done: (prev?.done ?? 0) + (res.ok ? 1 : 0) } : res;
      },
      (error): (FormState & { done?: number }) | undefined => ({ error }),
    ),
    undefined,
  );
  return (
    <form
      ref={ref}
      action={formAction}
      className={className}
      onReset={keepValues}
      key={resetOnOk ? `ok-${state?.done ?? 0}` : undefined}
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
