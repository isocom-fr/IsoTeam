"use client";

export default function Error({ error, reset }: { error: Error; reset: () => void }) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-3 p-8 text-center">
      <h1 className="font-display text-xl font-bold text-navy">Un problème est survenu</h1>
      <p className="max-w-md text-sm text-muted">{error.message || "Erreur inattendue."}</p>
      <button className="btn btn-primary" onClick={reset}>Réessayer</button>
    </div>
  );
}
