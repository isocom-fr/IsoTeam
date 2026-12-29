"use client";

import { useState } from "react";
import { useTransition } from "@/components/client/use-safe-transition";
import { CheckCircle2, ListChecks } from "lucide-react";
import { acknowledgeMessage } from "@/lib/ack-actions";

export type AckView = {
  total: number;
  done: number;
  mine: boolean;
  isAuthor: boolean;
  confirmed?: { id: string; name: string; at: string }[];
  pending?: { id: string; name: string }[];
};

const fmt = new Intl.DateTimeFormat("fr-FR", { timeZone: "Europe/Paris", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

/**
 * Bloc « À lire et confirmer » sous une publication : bouton « J'ai lu » pour les destinataires,
 * compteur pour tous, détail (qui a lu, qui n'a pas encore lu) pour l'auteur et les propriétaires.
 */
export function AckBox({ messageId, ack, canConfirm = true }: { messageId: string; ack: AckView; canConfirm?: boolean }) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const [confirmed, setMine] = useState(false);
  const mine = ack.mine || confirmed;
  const done = ack.done + (confirmed && !ack.mine ? 1 : 0);
  return (
    <div className="mt-2 rounded-md border border-line bg-paper px-3 py-2 text-[13px]">
      <div className="flex flex-wrap items-center gap-2">
        <ListChecks size={16} className="shrink-0 text-navy" aria-hidden />
        <span className="font-semibold text-navy">À lire et confirmer</span>
        <span className="text-muted">
          · Lu par {done} sur {ack.total}
        </span>
        {(ack.confirmed || ack.pending) && (
          <button type="button" className="text-[12.5px] font-semibold text-navy hover:underline" aria-expanded={open} onClick={() => setOpen(!open)}>
            {open ? "Masquer le détail" : "Voir le détail"}
          </button>
        )}
        <span className="ml-auto">
          {ack.isAuthor || (!mine && !canConfirm) ? null : mine ? (
            <span className="flex items-center gap-1 text-green-800">
              <CheckCircle2 size={16} aria-hidden /> Vous avez confirmé la lecture
            </span>
          ) : (
            <button
              type="button"
              className="btn btn-primary px-3 py-1 text-[13px]"
              disabled={pending}
              onClick={() =>
                start(async () => {
                  setError(null);
                  const res = await acknowledgeMessage(messageId);
                  if (res.error) setError(res.error);
                  else setMine(true);
                })
              }
            >
              {pending ? "Envoi…" : "J’ai lu"}
            </button>
          )}
        </span>
      </div>
      {error && <p role="alert" className="mt-1 text-red-700">{error}</p>}
      {open && (
        <div className="mt-2 grid gap-3 sm:grid-cols-2">
          <div>
            <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted">Pas encore lu ({ack.pending?.length ?? 0})</p>
            <ul className="space-y-0.5">
              {(ack.pending ?? []).map((p) => <li key={p.id}>{p.name}</li>)}
              {ack.pending?.length === 0 && <li className="text-muted">Tout le monde a confirmé.</li>}
            </ul>
          </div>
          <div>
            <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted">Lu ({ack.confirmed?.length ?? 0})</p>
            <ul className="space-y-0.5">
              {(ack.confirmed ?? []).map((c) => (
                <li key={c.id}>
                  {c.name} <span className="text-xs text-muted">· {fmt.format(new Date(c.at))}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}
    </div>
  );
}
