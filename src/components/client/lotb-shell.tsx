"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useTransition } from "@/components/client/use-safe-transition";
import { useRouter } from "next/navigation";
import { CalendarDays, Hash, MessageCircle, Search, SquareKanban, User, Users, Bell } from "lucide-react";
import { finishOnboarding } from "@/lib/lotb-actions";
import { normSearch } from "@/lib/search-norm";
import { purgeOldDrafts } from "@/lib/drafts";
import type { QuickItem, QuickResponse } from "@/lib/api-types";
import { readJson } from "@/lib/read-json";
import { useOverlay } from "@/components/client/overlay";


const norm = normSearch;

/**
 * Recherche rapide façon Teams : Ctrl+K (ou Ctrl+E) ouvre la liste des conversations, canaux et personnes ;
 * Entrée ouvre l'élément, ou lance la recherche complète. Alt+N : nouveau message.
 */
export function CommandPalette() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [items, setItems] = useState<QuickItem[] | null>(null);
  const [index, setIndex] = useState(0);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && (k === "k" || k === "e")) {
        if (e.defaultPrevented) return; // Ctrl+E dans la zone de saisie : code
        e.preventDefault();
        setOpen(true);
      } else if (e.altKey && !e.ctrlKey && !e.metaKey && k === "n") {
        e.preventDefault();
        router.push("/conversations/new");
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [router]);

  useEffect(() => {
    if (!open) return;
    input.current?.focus();
    fetch("/api/quick", { cache: "no-store" })
      .then((r) => readJson<QuickResponse>(r, { items: [], recent: [] }))
      .then((d) => setItems(d.items))
      .catch(() => setItems([]));
  }, [open]);

  const shown = useMemo(() => {
    const all = items ?? [];
    const words = norm(q).split(/\s+/).filter(Boolean);
    const hits = words.length ? all.filter((i) => words.every((w) => norm(`${i.label} ${i.hint}`).includes(w))) : all.filter((i) => i.kind === "conversation");
    return hits.slice(0, 8);
  }, [items, q]);
  const rows = q.trim() ? [...shown, { kind: "recherche" as const, label: `Rechercher « ${q.trim()} »`, hint: "Messages, fichiers et tâches", href: `/recherche?q=${encodeURIComponent(q.trim())}` }] : shown;

  const close = () => {
    setOpen(false);
    setQ("");
    setIndex(0);
  };
  useOverlay(open, close);
  const go = (href: string) => {
    close();
    router.push(href);
  };
  if (!open) return null;
  const icon = (k: string) => (k === "conversation" ? MessageCircle : k === "canal" ? Hash : k === "personne" ? User : Search);
  return (
    <div className="fixed inset-0 z-[100] flex items-start justify-center bg-black/30 px-3 pt-[12vh]" onMouseDown={(e) => e.target === e.currentTarget && close()}>
      <div role="dialog" aria-modal="true" aria-label="Recherche rapide" className="w-full max-w-xl overflow-hidden rounded-xl border border-line bg-white shadow-2xl">
        <div className="flex items-center gap-2 border-b border-line px-3">
          <Search size={18} className="text-muted" aria-hidden />
          <input
            ref={input}
            value={q}
            onChange={(e) => { setQ(e.target.value); setIndex(0); }}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") { e.preventDefault(); setIndex((i) => Math.min(i + 1, rows.length - 1)); }
              else if (e.key === "ArrowUp") { e.preventDefault(); setIndex((i) => Math.max(i - 1, 0)); }
              else if (e.key === "Enter" && rows[index]) { e.preventDefault(); go(rows[index].href); }
            }}
            placeholder="Aller à une conversation, un canal, une personne…"
            aria-label="Rechercher"
            className="h-12 flex-1 bg-transparent text-[15px] outline-none"
          />
          <kbd className="rounded border border-line px-1.5 text-[11px] text-muted">Échap</kbd>
        </div>
        <ul role="listbox" className="max-h-[50vh] overflow-y-auto py-1">
          {items === null && <li className="px-4 py-3 text-sm text-muted">Chargement…</li>}
          {items !== null && rows.length === 0 && <li className="px-4 py-3 text-sm text-muted">Tapez pour chercher.</li>}
          {rows.map((r, i) => {
            const Icon = icon(r.kind);
            return (
              <li key={`${r.kind}-${r.href}`} role="option" aria-selected={i === index}>
                <button type="button" onMouseEnter={() => setIndex(i)} onClick={() => go(r.href)} className={`flex w-full items-center gap-3 px-4 py-2 text-left text-sm ${i === index ? "bg-navy-50" : ""}`}>
                  <Icon size={16} className="shrink-0 text-muted" aria-hidden />
                  <span className="min-w-0 flex-1 truncate">{r.label}</span>
                  <span className="shrink-0 truncate text-xs text-muted">{r.hint}</span>
                </button>
              </li>
            );
          })}
        </ul>
        <p className="border-t border-line px-4 py-2 text-[11px] text-muted">Ctrl+K ou Ctrl+E : recherche rapide · Alt+N : nouveau message · ↑↓ puis Entrée</p>
      </div>
    </div>
  );
}

const STEPS = [
  { icon: Users, title: "Équipes et canaux", text: "Chaque pôle a son équipe, et chaque sujet son canal. Publiez, répondez dans le fil, mentionnez un collègue avec @. Mettez vos canaux préférés en favoris." },
  { icon: MessageCircle, title: "Conversation", text: "Pour échanger en privé avec une personne ou un petit groupe, comme dans Teams. Vous pouvez aussi vous écrire à vous-même pour garder des notes." },
  { icon: SquareKanban, title: "Tâches", text: "Vos tableaux de tâches, avec échéances et rappels. Une carte peut être créée directement depuis un message (menu « … »)." },
  { icon: CalendarDays, title: "Agenda", text: "Connectez votre compte Google pour voir votre agenda et le nombre de mails non lus dans IsoTeams." },
  { icon: Bell, title: "Restez informé sans être dérangé", text: "Activez les notifications sur cet appareil, choisissez votre présence (Disponible, Occupé, Ne pas déranger) et coupez les conversations trop bavardes avec la cloche." },
];

/** Prise en main : quelques écrans à la première connexion (revoir depuis Mon compte). */
export function Onboarding({ name }: { name: string }) {
  const [step, setStep] = useState(0);
  const [hidden, setHidden] = useState(false);
  const [, start] = useTransition();
  if (hidden) return null;
  const done = () => {
    setHidden(true);
    start(() => finishOnboarding());
  };
  const s = STEPS[step];
  const last = step === STEPS.length - 1;
  return (
    <div className="fixed inset-0 z-[90] flex items-center justify-center bg-black/40 px-4">
      <div role="dialog" aria-modal="true" aria-label="Bienvenue dans IsoTeams" className="w-full max-w-md rounded-xl bg-white p-6 shadow-2xl">
        <p className="text-sm text-muted">Bienvenue {name} 👋</p>
        <div className="mt-4 flex items-center gap-3">
          <span className="inline-flex h-11 w-11 items-center justify-center rounded-full bg-navy-50 text-navy"><s.icon size={22} aria-hidden /></span>
          <h2 className="font-display text-xl font-semibold">{s.title}</h2>
        </div>
        <p className="mt-3 text-[15px] leading-relaxed text-text/90">{s.text}</p>
        <div className="mt-5 flex items-center gap-1.5" aria-hidden>
          {STEPS.map((_, i) => <span key={i} className={`h-1.5 rounded-full ${i === step ? "w-6 bg-coral" : "w-1.5 bg-line"}`} />)}
        </div>
        <div className="mt-5 flex items-center justify-between">
          <button type="button" onClick={done} className="text-sm text-muted hover:text-text">Passer</button>
          <div className="flex gap-2">
            {step > 0 && <button type="button" className="btn btn-ghost" onClick={() => setStep(step - 1)}>Précédent</button>}
            <button type="button" className="btn btn-primary" onClick={() => (last ? done() : setStep(step + 1))}>{last ? "C’est parti" : "Suivant"}</button>
          </div>
        </div>
      </div>
    </div>
  );
}

/** Efface les brouillons de plus de 30 jours, une fois par chargement. */
export function DraftJanitor() {
  useEffect(() => {
    purgeOldDrafts();
  }, []);
  return null;
}
