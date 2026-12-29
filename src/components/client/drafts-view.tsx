"use client";

import { useEffect, useState } from "react";
import { useTransition } from "@/components/client/use-safe-transition";
import Link from "next/link";
import { clearDraft, DRAFTS_EVENT, draftText, draftUser, loadDraft } from "@/lib/drafts";
import { draftTargets } from "@/lib/list-actions";
import { IconTrash } from "@/components/icons";
import { showToast } from "@/components/client/toast";

type Item = { target: string; text: string; subject: string; at: number };
type Dest = { label: string; place: string; href: string };

/** Brouillons de cet appareil, avec leur destination (conversation, nouvelle publication, réponse dans un fil). */
function readDrafts(): Item[] {
  const uid = draftUser();
  if (!uid) return [];
  const prefix = `isoteams:draft:${uid}:`;
  const out: Item[] = [];
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (!k?.startsWith(prefix)) continue;
      const target = k.slice(prefix.length);
      if (target.startsWith("carte:")) continue; // retrouvé en rouvrant la carte
      const d = loadDraft(target);
      if (!d) continue;
      out.push({ target, text: draftText(target), subject: d.subject?.trim() ?? "", at: d.at });
    }
  } catch {}
  return out.sort((a, b) => b.at - a.at);
}

export function DraftsView() {
  const [items, setItems] = useState<Item[] | null>(null);
  const [dests, setDests] = useState<Record<string, Dest> | null>(null);
  const [, start] = useTransition();
  useEffect(() => {
    const load = () => setItems(readDrafts());
    load();
    window.addEventListener(DRAFTS_EVENT, load);
    window.addEventListener("storage", load);
    return () => {
      window.removeEventListener(DRAFTS_EVENT, load);
      window.removeEventListener("storage", load);
    };
  }, []);
  const key = items?.map((i) => i.target).join(",") ?? "";
  useEffect(() => {
    if (!key) return;
    start(async () => setDests(await draftTargets(key.split(","))));
  }, [key]);

  if (items === null) return null;
  if (items.length === 0) return <p className="card p-5 text-sm text-muted">Aucun brouillon en cours sur cet appareil.</p>;
  return (
    <ul className="card divide-y divide-line">
      {items.map((i) => {
        const d = dests?.[i.target];
        return (
          <li key={i.target} className="flex items-start gap-3 px-4 py-3">
            <div className="min-w-0 flex-1">
              {d ? (
                <Link href={d.href} className="block font-semibold text-navy hover:underline">
                  <span className="block truncate">{d.label}</span>
                </Link>
              ) : (
                <span className="block truncate font-semibold text-muted">{dests ? "Destination supprimée ou inaccessible" : "…"}</span>
              )}
              {d && <span className="block truncate text-xs text-muted">{d.place}</span>}
              <p className="mt-1 line-clamp-2 text-sm">
                {i.subject && <strong>{i.subject} · </strong>}
                {i.text || <span className="text-muted">(sans texte)</span>}
              </p>
              <p className="mt-0.5 text-[11.5px] text-muted">Modifié le {new Date(i.at).toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short", timeZone: "Europe/Paris" })}</p>
            </div>
            {dests && !d && (
              // Plus d'endroit où l'envoyer : le texte entier reste récupérable.
              <button type="button" onClick={() => void navigator.clipboard?.writeText([i.subject, i.text].filter(Boolean).join("\n")).then(() => showToast("Texte copié."))} className="rounded px-2 py-1 text-xs font-semibold text-navy hover:bg-black/5">
                Copier le texte
              </button>
            )}
            <button type="button" onClick={() => clearDraft(i.target)} className="rounded p-1.5 text-muted hover:bg-red-50 hover:text-red-700" aria-label="Supprimer ce brouillon" title="Supprimer ce brouillon">
              <IconTrash width={16} height={16} />
            </button>
          </li>
        );
      })}
    </ul>
  );
}
