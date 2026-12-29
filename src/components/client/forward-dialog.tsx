"use client";

import { useEffect, useMemo, useState } from "react";
import { useTransition } from "@/components/client/use-safe-transition";
import { Hash, MessageCircle, User } from "lucide-react";
import { forwardMessage, forwardTargets, type ForwardSource, type ForwardTarget } from "@/lib/forward-actions";
import { errorText } from "@/lib/user-error";

const ICON = { channel: Hash, conversation: MessageCircle, user: User };
const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** « Transférer » : choisir un canal, une conversation ou une personne, ajouter un mot, envoyer. */
export function ForwardDialog({ source, onClose }: { source: ForwardSource | ForwardSource[]; onClose: () => void }) {
  const count = Array.isArray(source) ? source.length : 1;
  const [targets, setTargets] = useState<ForwardTarget[] | null>(null);
  const [q, setQ] = useState("");
  const [picked, setPicked] = useState<ForwardTarget | null>(null);
  const [comment, setComment] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [pending, start] = useTransition();

  useEffect(() => {
    forwardTargets().then(setTargets).catch(() => setError("La liste des destinataires n’a pas pu être chargée."));
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  const list = useMemo(() => {
    const n = norm(q.trim());
    return (targets ?? []).filter((t) => !n || norm(`${t.label} ${t.hint ?? ""}`).includes(n)).slice(0, 40);
  }, [targets, q]);

  return (
    <div className="fixed inset-0 z-[60] flex items-start justify-center bg-black/40 p-4 pt-[12vh]" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div role="dialog" aria-modal="true" aria-label={count > 1 ? `Transférer ${count} messages` : "Transférer le message"} className="w-full max-w-md overflow-hidden rounded-xl border border-line bg-white shadow-2xl">
        <div className="border-b border-line px-4 py-3">
          <h2 className="font-display text-base font-semibold text-navy">{count > 1 ? `Transférer ${count} messages` : "Transférer le message"}</h2>
        </div>
        {done ? (
          <div className="space-y-3 p-4">
            <p className="text-sm">{count > 1 ? `${count} messages transférés` : "Message transféré"} à <b>{picked?.label}</b>.</p>
            <div className="flex justify-end"><button type="button" className="btn btn-primary" onClick={onClose}>Fermer</button></div>
          </div>
        ) : (
          <div className="space-y-3 p-4">
            {picked ? (
              <div className="flex items-center justify-between rounded-md bg-navy-50 px-3 py-2 text-sm">
                <span><b>{picked.label}</b>{picked.hint ? <span className="text-muted"> · {picked.hint}</span> : null}</span>
                <button type="button" className="text-xs text-navy hover:underline" onClick={() => setPicked(null)}>Changer</button>
              </div>
            ) : (
              <>
                <input autoFocus className="input" placeholder="Canal, conversation ou personne" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Rechercher un destinataire" />
                <ul className="max-h-64 overflow-y-auto rounded-md border border-line" role="listbox" aria-label="Destinataires">
                  {targets === null && <li className="px-3 py-3 text-sm text-muted">Chargement…</li>}
                  {targets !== null && list.length === 0 && <li className="px-3 py-3 text-sm text-muted">Aucun résultat.</li>}
                  {list.map((t) => {
                    const Icon = ICON[t.type];
                    return (
                      <li key={`${t.type}-${t.id}`}>
                        <button type="button" role="option" aria-selected={false} onClick={() => setPicked(t)} className="flex w-full items-center gap-2.5 px-3 py-2 text-left text-sm hover:bg-paper">
                          <Icon size={16} className="shrink-0 text-muted" aria-hidden />
                          <span className="min-w-0 flex-1 truncate">{t.label}</span>
                          {t.hint && <span className="shrink-0 truncate text-xs text-muted">{t.hint}</span>}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </>
            )}
            <textarea className="input min-h-[70px]" placeholder="Ajouter un message (facultatif)" value={comment} onChange={(e) => setComment(e.target.value)} aria-label="Message d’accompagnement" />
            {error && <p className="text-sm text-red-700" role="alert">{error}</p>}
            <div className="flex justify-end gap-2">
              <button type="button" className="btn btn-ghost" onClick={onClose}>Annuler</button>
              <button
                type="button"
                className="btn btn-primary"
                disabled={!picked || pending}
                onClick={() =>
                  start(async () => {
                    setError(null);
                    try {
                      await forwardMessage(source, { type: picked!.type, id: picked!.id }, comment);
                      setDone(true);
                    } catch (e) {
                      setError(errorText(e, "Le transfert n’a pas abouti."));
                    }
                  })
                }
              >
                {pending ? "Envoi…" : "Transférer"}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
