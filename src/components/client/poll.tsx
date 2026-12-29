"use client";

import { useState } from "react";
import { useTransition } from "@/components/client/use-safe-transition";
import { BarChart3, Plus, X } from "lucide-react";
import { createPoll, setPollClosed, votePoll } from "@/lib/poll-actions";
import { POLL_MAX_OPTIONS } from "@/lib/poll-rules";
import { errorText } from "@/lib/user-error";
import { useOverlay } from "@/components/client/overlay";
import type { PollView } from "@/lib/poll-view";

/** Carte d'un sondage : vote (choix unique ou multiple), résultats en barres, votants (sauf anonyme), clôture. */
export function PollCard({ poll, canVote = true }: { poll: PollView; canVote?: boolean }) {
  const [mine, setMine] = useState<number[]>(poll.mine);
  // Vote changé sur un autre appareil : la valeur du serveur remplace la mienne quand elle change.
  const server = poll.mine.join();
  const [seen, setSeen] = useState(server);
  if (seen !== server) {
    setSeen(server);
    setMine(poll.mine);
  }
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  // Résultats tenant compte de mon vote local (affichage immédiat, le serveur confirme au rechargement).
  const counts = poll.counts.map((c, i) => c - (poll.mine.includes(i) ? 1 : 0) + (mine.includes(i) ? 1 : 0));
  const hadVoted = poll.mine.length > 0;
  const voters = poll.voters - (hadVoted ? 1 : 0) + (mine.length > 0 ? 1 : 0);
  const max = Math.max(1, ...counts);

  function choose(i: number) {
    if (poll.closed || pending || !canVote) return;
    const next = poll.multiple ? (mine.includes(i) ? mine.filter((x) => x !== i) : [...mine, i]) : mine.includes(i) ? [] : [i];
    const before = mine;
    setMine(next);
    setError(null);
    start(async () => {
      const res = await votePoll(poll.id, next).catch((e) => ({ error: errorText(e, "Vote non enregistré. Vérifiez la connexion.") }));
      if (res.error) {
        setError(res.error);
        setMine(before);
      }
    });
  }

  return (
    <div className="mt-1.5 w-full min-w-[240px] max-w-[460px] rounded-md border border-line bg-white p-3 text-[13.5px] text-text">
      <p className="mb-0.5 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted">
        <BarChart3 size={14} aria-hidden /> Sondage{poll.multiple ? " · plusieurs choix possibles" : ""}{poll.anonymous ? " · anonyme" : ""}{poll.closed ? " · clos" : ""}
      </p>
      <p className="mb-2 font-semibold">{poll.question}</p>
      <ul className="space-y-1.5" role={poll.multiple ? "group" : "radiogroup"} aria-label={poll.question}>
        {poll.options.map((o, i) => {
          const on = mine.includes(i);
          const pct = voters ? Math.round((counts[i] / voters) * 100) : 0;
          // Votants (sondage non anonyme) : les autres, puis « Vous » selon mon vote local.
          const shown = poll.names ? [...poll.names[i].filter((n) => n !== "Vous"), ...(on ? ["Vous"] : [])] : null;
          return (
            <li key={i}>
              <button
                type="button"
                role={poll.multiple ? "checkbox" : "radio"}
                aria-checked={on}
                disabled={poll.closed || !canVote}
                onClick={() => choose(i)}
                className={`relative w-full overflow-hidden rounded-md border px-3 py-1.5 text-left transition ${on ? "border-navy" : "border-line hover:border-navy/50"} disabled:cursor-default`}
                title={shown && shown.length ? shown.join(", ") : undefined}
              >
                <span className="absolute inset-y-0 left-0 bg-navy-50 transition-[width]" style={{ width: `${(counts[i] / max) * 100}%` }} aria-hidden />
                <span className="relative flex items-center gap-2">
                  <span className={`flex h-4 w-4 shrink-0 items-center justify-center border ${poll.multiple ? "rounded-sm" : "rounded-full"} ${on ? "border-navy bg-navy text-white" : "border-muted/60 bg-white"}`} aria-hidden>
                    {on && <span className={poll.multiple ? "text-[10px] leading-none" : "h-1.5 w-1.5 rounded-full bg-white"}>{poll.multiple ? "✓" : ""}</span>}
                  </span>
                  <span className="min-w-0 flex-1 truncate">{o}</span>
                  <span className="shrink-0 text-xs tabular-nums text-muted">{counts[i]} · {pct} %</span>
                </span>
              </button>
              {shown && shown.length > 0 && <p className="mt-0.5 truncate pl-1 text-[11px] text-muted">{shown.join(", ")}</p>}
            </li>
          );
        })}
      </ul>
      <div className="mt-2 flex items-center gap-2 text-xs text-muted">
        <span>{voters} {voters > 1 ? "votants" : "votant"}</span>
        {poll.isCreator && (
          <button
            type="button"
            className="ml-auto font-semibold text-navy hover:underline"
            onClick={() => start(async () => { const r = await setPollClosed(poll.id, !poll.closed); if (r.error) setError(r.error); })}
          >
            {poll.closed ? "Rouvrir le sondage" : "Clore le sondage"}
          </button>
        )}
      </div>
      {error && <p role="alert" className="mt-1 text-xs text-red-700">{error}</p>}
    </div>
  );
}

/** Fenêtre de création d'un sondage (conversation ou canal). */
export function PollDialog({ target, onClose }: { target: { conversationId: string } | { channelId: string }; onClose: () => void }) {
  const [question, setQuestion] = useState("");
  const [options, setOptions] = useState(["", ""]);
  const [multiple, setMultiple] = useState(false);
  const [anonymous, setAnonymous] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  // Clic à côté : la fenêtre ne se ferme que si rien n'a été tapé.
  const dirty = !!question.trim() || options.some((o) => o.trim());
  useOverlay(true, onClose);
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onMouseDown={(e) => e.target === e.currentTarget && !dirty && onClose()}>
      <form
        role="dialog"
        aria-modal="true"
        aria-label="Créer un sondage"
        className="w-full max-w-md space-y-3 rounded-xl border border-line bg-white p-5 text-text shadow-2xl"

        onSubmit={(e) => {
          e.preventDefault();
          setError(null);
          start(async () => {
            const res = await createPoll(target, { question, options, multiple, anonymous });
            if (res.error) setError(res.error);
            else onClose();
          });
        }}
      >
        <h2 className="flex items-center gap-2 font-display text-lg font-semibold"><BarChart3 size={20} className="text-navy" aria-hidden /> Créer un sondage</h2>
        <div>
          <label className="label" htmlFor="poll-q">Question</label>
          <input id="poll-q" className="input" value={question} onChange={(e) => setQuestion(e.target.value)} maxLength={200} autoFocus required placeholder="Ex. : quelle date pour le repas d’équipe ?" />
        </div>
        <fieldset className="space-y-2">
          <legend className="label">Choix</legend>
          {options.map((o, i) => (
            <div key={i} className="flex gap-2">
              <input className="input" value={o} maxLength={100} aria-label={`Choix ${i + 1}`} placeholder={`Choix ${i + 1}`} onChange={(e) => setOptions(options.map((x, j) => (j === i ? e.target.value : x)))} />
              {options.length > 2 && (
                <button type="button" className="rounded p-2 text-muted hover:bg-black/5 hover:text-text" aria-label={`Retirer le choix ${i + 1}`} onClick={() => setOptions(options.filter((_, j) => j !== i))}>
                  <X size={16} aria-hidden />
                </button>
              )}
            </div>
          ))}
          {options.length < POLL_MAX_OPTIONS && (
            <button type="button" className="flex items-center gap-1 text-sm font-semibold text-navy hover:underline" onClick={() => setOptions([...options, ""])}>
              <Plus size={15} aria-hidden /> Ajouter un choix
            </button>
          )}
        </fieldset>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={multiple} onChange={(e) => setMultiple(e.target.checked)} /> Plusieurs choix possibles</label>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={anonymous} onChange={(e) => setAnonymous(e.target.checked)} /> Votes anonymes (seuls les totaux sont visibles)</label>
        {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
        <div className="flex justify-end gap-2 pt-1">
          <button type="button" className="btn btn-outline" onClick={onClose}>Annuler</button>
          <button className="btn btn-primary" disabled={pending}>{pending ? "Envoi…" : "Envoyer le sondage"}</button>
        </div>
      </form>
    </div>
  );
}
