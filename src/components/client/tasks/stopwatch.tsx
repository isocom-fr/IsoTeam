"use client";

import { useEffect, useState } from "react";
import { editStopwatch, setStopwatch } from "@/lib/task-actions";
import { useAction } from "@/components/client/tasks/bits";

export function formatDuration(s: number) {
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  return `${h}:${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}`;
}

/** Secondes écoulées, recalculées chaque seconde quand le chronomètre tourne (0 au premier rendu serveur). */
function useElapsed(total: number, startedAt: string | null) {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    if (!startedAt) return;
    const tick = () => setNow(Date.now());
    const first = setTimeout(tick, 0);
    const t = setInterval(tick, 1000);
    return () => { clearTimeout(first); clearInterval(t); };
  }, [startedAt]);
  if (!startedAt || now === null) return total;
  return total + Math.max(0, Math.floor((now - new Date(startedAt).getTime()) / 1000));
}

export function StopwatchBadge({ total, startedAt }: { total: number; startedAt: string | null }) {
  const s = useElapsed(total, startedAt);
  return (
    <span
      className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-xs tabular-nums ${startedAt ? "bg-coral-50 font-semibold text-coral-700" : "bg-black/5 text-muted"}`}
      title={startedAt ? "Chronomètre en marche" : "Temps passé"}
      aria-label={`Chronomètre : ${formatDuration(s)}${startedAt ? ", en marche" : ""}`}
    >
      ⏱ {formatDuration(s)}
    </span>
  );
}

/** Chronomètre de la fiche carte : démarrer, arrêter, corriger, remettre à zéro. */
export function StopwatchControl({ cardId, total, startedAt, canEdit }: { cardId: string; total: number; startedAt: string | null; canEdit: boolean }) {
  const s = useElapsed(total, startedAt);
  const { run, pending, error } = useAction();
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState("");
  if (!canEdit) return s > 0 ? <StopwatchBadge total={total} startedAt={startedAt} /> : <span className="text-sm text-muted">Aucun</span>;
  return (
    <div className="flex flex-wrap items-center gap-2">
      {editing ? (
        <form className="flex items-center gap-1" onSubmit={(e) => { e.preventDefault(); run(async () => { await editStopwatch(cardId, value); setEditing(false); }); }}>
          <label className="sr-only" htmlFor="stopwatch-edit">Temps passé (h:mm)</label>
          <input id="stopwatch-edit" autoFocus value={value} onChange={(e) => setValue(e.target.value)} placeholder="1:30" className="w-20 rounded border border-line px-2 py-1 text-sm" onKeyDown={(e) => e.key === "Escape" && (e.stopPropagation(), setEditing(false))} />
          <button className="btn btn-primary px-2 py-1 text-xs">OK</button>
        </form>
      ) : (
        <button type="button" className="rounded px-1 font-mono text-sm tabular-nums hover:bg-black/5" title="Corriger le temps" onClick={() => { setValue(formatDuration(s).slice(0, -3)); setEditing(true); }} aria-label={`Temps passé ${formatDuration(s)}, cliquer pour corriger`}>
          {formatDuration(s)}
        </button>
      )}
      <button type="button" disabled={pending} className={`rounded px-2 py-1 text-xs font-semibold ${startedAt ? "bg-coral text-white" : "bg-navy text-white"}`} onClick={() => run(() => setStopwatch(cardId, startedAt ? "stop" : "start"))}>
        {startedAt ? "■ Arrêter" : "▶ Démarrer"}
      </button>
      {(s > 0 || startedAt) && (
        <button type="button" disabled={pending} className="text-xs text-muted hover:text-red-700" onClick={() => confirm("Remettre le chronomètre à zéro ?") && run(() => setStopwatch(cardId, "reset"))}>
          Remettre à zéro
        </button>
      )}
      {error && <p role="alert" className="w-full text-xs text-red-700">{error}</p>}
    </div>
  );
}
