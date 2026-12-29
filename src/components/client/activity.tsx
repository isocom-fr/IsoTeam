"use client";

import { useEffect, useRef, useState } from "react";
import { useTransition } from "@/components/client/use-safe-transition";
import { useRouter } from "next/navigation";
import { BellRing, CheckCheck, Eye, EyeOff, MoveHorizontal, Search, Settings2, Trash2, BellOff, X } from "lucide-react";
import { markAllActivityRead, setActivityRead } from "@/lib/actions";
import { setChannelNotifLevel } from "@/lib/channel-actions";
import { setConversationMuted } from "@/lib/lotb-actions";
import { CHANNEL_NOTIF_LEVELS } from "@/lib/channel-notif";
import { ContextArea, MoreMenu, type MenuItem } from "@/components/client/menu";
import { useDomFilter } from "@/components/client/list-filter";
import { safely } from "@/components/client/toast";
import { dismissWithUndo, SwipeOptionsDialog } from "@/components/client/activity-swipe";

/**
 * En-tête de la liste Activité (lot D2) : « … » avec Tout marquer comme lu et Paramètres de notification,
 * puis la loupe pour filtrer la liste (ordre de Teams, lot F).
 */
export function ActivityTools() {
  const [, start] = useTransition();
  const router = useRouter();
  const [searching, setSearching] = useState(false);
  const [swipeOptions, setSwipeOptions] = useState(false);
  const [query, setQuery] = useState("");
  const root = useRef<HTMLElement | null>(null);
  const input = useRef<HTMLInputElement>(null);
  // La liste est rendue par la page (serveur) : on la retrouve par son identifiant.
  useEffect(() => {
    root.current = document.getElementById("activity-list");
  }, []);
  useDomFilter(root, query, () => true);
  useEffect(() => {
    if (searching) input.current?.focus();
  }, [searching]);
  // Maj+Échap : tout marquer comme lu (hors saisie de texte).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || !e.shiftKey) return;
      const t = e.target as HTMLElement | null;
      if (t?.closest("input, textarea, [contenteditable=true]")) return;
      e.preventDefault();
      start(async () => void (await safely(() => markAllActivityRead())));
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);
  return (
    <>
      <span className="flex items-center gap-0.5">
        <MoreMenu
          label="Options de l’activité"
          items={[
            // Toujours proposé, comme dans Teams (lot G) ; raccourci Maj+Échap.
            { label: "Tout marquer comme lu", icon: CheckCheck, kbd: "Maj+Échap", onSelect: () => start(async () => void (await safely(() => markAllActivityRead()))) },
            { label: "Options de balayage", icon: MoveHorizontal, onSelect: () => setSwipeOptions(true) },
            { label: "Paramètres de notification", icon: Settings2, onSelect: () => router.push("/compte?section=notifications") },
          ]}
        />
        {swipeOptions && <SwipeOptionsDialog onClose={() => setSwipeOptions(false)} />}
        <button type="button" onClick={() => { setSearching(!searching); setQuery(""); }} aria-expanded={searching} className="rounded p-1 text-muted hover:bg-black/5 hover:text-text" aria-label="Filtrer les notifications" title="Filtrer les notifications">
          <Search size={18} aria-hidden />
        </button>
      </span>
      {searching && (
        <div className="relative order-last mt-2 w-full">
          <input
            ref={input}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Escape") { setSearching(false); setQuery(""); } }}
            placeholder="Filtrer par personne, texte ou canal"
            aria-label="Filtrer les notifications"
            className="input h-8 pr-8 text-[13px]"
          />
          <button type="button" onClick={() => { setSearching(false); setQuery(""); }} className="absolute right-1.5 top-1.5 rounded p-0.5 text-muted hover:text-text" aria-label="Fermer le filtre">
            <X size={14} aria-hidden />
          </button>
        </div>
      )}
    </>
  );
}

/** Passe en lu les notifications du fil ouvert, chacune une seule fois (« marquer comme non lu » reste possible ensuite). */
export function MarkActivityRead({ threadId, keys }: { threadId: string; keys: string[] }) {
  const done = useRef<{ threadId: string; keys: Set<string> }>({ threadId, keys: new Set() });
  const list = keys.join("\n");
  useEffect(() => {
    if (done.current.threadId !== threadId) done.current = { threadId, keys: new Set() };
    // Aussi les réponses arrivées pendant que le fil est ouvert (audit du 28/12/2026), si la page est regardée.
    const mark = () => {
      if (document.visibilityState !== "visible") return;
      const fresh = list.split("\n").filter((k) => k && !done.current.keys.has(k));
      if (!fresh.length) return;
      for (const k of fresh) done.current.keys.add(k);
      setActivityRead(fresh, true).catch(() => {});
    };
    mark();
    document.addEventListener("visibilitychange", mark);
    return () => document.removeEventListener("visibilitychange", mark);
  }, [threadId, list]);
  return null;
}

/** Notification de la liste : « … », clic droit et appui long (lot D2). */
export function ActivityItemMenu({
  activityKey,
  read,
  channelId,
  conversationId,
  children,
}: {
  activityKey: string;
  read: boolean;
  channelId?: string;
  conversationId?: string;
  children: React.ReactNode;
}) {
  const [, startT] = useTransition();
  const router = useRouter();
  const start = (fn: () => Promise<unknown>) => startT(async () => { await safely(fn); });
  const manage: MenuItem[] = channelId
    ? CHANNEL_NOTIF_LEVELS.map((l) => ({ label: l.label, onSelect: () => start(() => setChannelNotifLevel(channelId, l.id)) }))
    : conversationId
      ? [
          { label: "Mettre la conversation en sourdine", icon: BellOff, onSelect: () => start(() => setConversationMuted(conversationId, true)) },
          { label: "Réactiver les notifications", icon: BellRing, onSelect: () => start(() => setConversationMuted(conversationId, false)) },
        ]
      : [];
  const items: MenuItem[] = [
    { label: read ? "Marquer comme non lu" : "Marquer comme lu", icon: read ? EyeOff : Eye, onSelect: () => start(() => setActivityRead([activityKey], !read)) },
    { label: "Supprimer", icon: Trash2, onSelect: () => startT(() => dismissWithUndo([activityKey])) },
    {
      label: "Gérer les notifications",
      icon: Settings2,
      sep: true,
      children: [...manage, { label: "Paramètres de notification", icon: Settings2, sep: manage.length > 0, onSelect: () => router.push("/compte?section=notifications") }],
    },
  ];
  return (
    <ContextArea items={items} label="Options de la notification">
      {children}
      <div className="absolute right-1 top-2 opacity-100 sm:opacity-0 sm:group-hover/item:opacity-100 sm:focus-within:opacity-100 [&:has([aria-expanded=true])]:opacity-100">
        <MoreMenu label="Options de la notification" items={items} />
      </div>
    </ContextArea>
  );
}
