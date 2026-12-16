"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { usePathname } from "next/navigation";
import { Forward, X } from "lucide-react";
import { ForwardDialog } from "@/components/client/forward-dialog";

/**
 * Mode sélection (« Sélectionner » dans le menu d'un message) : cases à cocher sur les messages,
 * 5 au plus, puis « Transférer » envoie un seul message qui regroupe les extraits dans l'ordre d'affichage.
 */
export const MAX_SELECTED = 5;
type Sel = { kind: "message" | "chat"; ids: string[] } | null;
let sel: Sel = null;
const subs = new Set<() => void>();
const emit = () => subs.forEach((f) => f());
const subscribe = (fn: () => void) => {
  subs.add(fn);
  return () => subs.delete(fn);
};

export function startSelection(kind: "message" | "chat", id: string) {
  sel = { kind, ids: [id] };
  emit();
}
export function toggleSelected(id: string) {
  if (!sel) return;
  const has = sel.ids.includes(id);
  if (!has && sel.ids.length >= MAX_SELECTED) return;
  sel = { ...sel, ids: has ? sel.ids.filter((x) => x !== id) : [...sel.ids, id] };
  emit();
}
export function endSelection() {
  sel = null;
  emit();
}
export function useSelection() {
  return useSyncExternalStore(subscribe, () => sel, () => null);
}

/** Case à cocher posée sur un message en mode sélection. */
export function SelectBox({ kind, id }: { kind: "message" | "chat"; id: string }) {
  const s = useSelection();
  if (!s || s.kind !== kind) return null;
  const checked = s.ids.includes(id);
  const full = !checked && s.ids.length >= MAX_SELECTED;
  return (
    <input
      type="checkbox"
      checked={checked}
      disabled={full}
      onChange={() => toggleSelected(id)}
      aria-label={checked ? "Désélectionner ce message" : "Sélectionner ce message"}
      title={full ? `${MAX_SELECTED} messages au plus` : undefined}
      className="h-4 w-4 shrink-0 cursor-pointer accent-[var(--color-navy,#1e304f)]"
    />
  );
}

/** Barre du mode sélection, en bas de l'écran. */
export function SelectionBar() {
  const s = useSelection();
  const [forwarding, setForwarding] = useState(false);
  const path = usePathname();
  // Changer de page quitte la sélection.
  useEffect(() => endSelection, [path]);
  if (!s) return null;
  // Ordre d'affichage (du plus ancien au plus récent), pas l'ordre des clics.
  const ordered = [...s.ids].sort((a, b) => {
    const ea = document.getElementById(`msg-${a}`);
    const eb = document.getElementById(`msg-${b}`);
    return ea && eb ? (ea.compareDocumentPosition(eb) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1) : 0;
  });
  return (
    <>
      <div role="toolbar" aria-label="Messages sélectionnés" className="fixed inset-x-0 bottom-16 z-40 mx-auto flex w-[min(30rem,calc(100vw-1.5rem))] items-center gap-3 rounded-xl border border-line bg-white px-4 py-2.5 text-sm shadow-2xl md:bottom-6">
        <span className="flex-1">
          <b>{s.ids.length}</b> message{s.ids.length > 1 ? "s" : ""} sélectionné{s.ids.length > 1 ? "s" : ""} <span className="text-muted">({MAX_SELECTED} au plus)</span>
        </span>
        <button type="button" className="btn btn-primary h-8 px-3 text-xs" disabled={s.ids.length === 0} onClick={() => setForwarding(true)}>
          <Forward size={14} aria-hidden /> Transférer
        </button>
        <button type="button" className="rounded p-1 text-muted hover:bg-paper hover:text-text" onClick={endSelection} aria-label="Quitter la sélection">
          <X size={16} aria-hidden />
        </button>
      </div>
      {forwarding && (
        <ForwardDialog
          source={ordered.map((id) => ({ kind: s.kind, id }))}
          onClose={() => {
            setForwarding(false);
            endSelection();
          }}
        />
      )}
    </>
  );
}
