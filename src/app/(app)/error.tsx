"use client";

import { errorText } from "@/lib/user-error";

/** Erreur d'une page : message en français (erreurs prévues), « Réessayer » relit les données du serveur. */
export default function Error({ error, retry }: { error: unknown; retry: () => void }) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-3 p-8 text-center">
      <h1 className="font-display text-xl font-bold text-navy">Un problème est survenu</h1>
      <p className="max-w-md text-sm text-muted">{errorText(error, "Erreur inattendue. Réessayez dans un instant.")}</p>
      <button className="btn btn-primary" onClick={() => retry()}>Réessayer</button>
    </div>
  );
}
