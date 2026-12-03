"use client";

export default function Error({ error, reset }: { error: Error; reset: () => void }) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-3 p-8 text-center">
      <h1 className="font-display text-2xl font-bold text-ink">Something went sideways</h1>
      <p className="max-w-md text-sm text-muted">{error.message || "An unexpected error occurred."}</p>
      <button className="btn btn-primary" onClick={reset}>Try again</button>
    </div>
  );
}
