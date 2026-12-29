"use client";

import { useEffect, useRef, useState } from "react";
import { useTransition } from "@/components/client/use-safe-transition";
import { useRouter } from "next/navigation";
import { hideAllChannels, markChannelRead, setChannelFavorite, setChannelHidden, setChannelNotifLevel } from "@/lib/channel-actions";
import { setListPref, setTeamHidden } from "@/lib/list-actions";
import { deleteChannel, deleteTeam, leaveTeam } from "@/lib/actions";
import { CHANNEL_NOTIF_LEVELS } from "@/lib/channel-notif";
import { ContextArea, MoreMenu, type MenuItem } from "@/components/client/menu";
import { safely } from "@/components/client/toast";
import { ListSearch, useDomFilter } from "@/components/client/list-filter";
import { ArrowDownToLine, Bell, CheckCheck, Eye, EyeOff, LayoutGrid, Link2, LogOut, Pencil, Plus, Settings2, Star, Trash2, UserPlus, Users } from "lucide-react";

/** Marque le canal ouvert comme lu, à l'ouverture puis à chaque nouveau message affiché. */
export function MarkChannelRead({ channelId, stamp }: { channelId: string; stamp: string }) {
  const router = useRouter();
  useEffect(() => {
    if (document.visibilityState !== "visible") return;
    let alive = true;
    markChannelRead(channelId)
      .then((changed) => {
        if (alive && changed) router.refresh();
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [channelId, stamp, router]);
  return null;
}

/** Canaux masqués d'une équipe, repliés sous « Afficher tous les canaux (n) ». */
export function HiddenChannels({ count, children }: { count: number; children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      {/* Toujours rendus (masqués), pour que le filtre de la liste les trouve. */}
      <div data-hidden-channels hidden={!open}>{children}</div>
      <button
        type="button"
        onClick={() => setOpen(!open)}
        className="block w-full rounded-md px-2 py-1 text-left text-[12.5px] text-navy-600 hover:bg-black/[0.04] hover:underline [[data-filtering]_&]:hidden"
      >
        {open ? "Masquer les canaux masqués" : `Afficher tous les canaux (${count})`}
      </button>
    </>
  );
}

export type ChannelMenuData = {
  channelId: string;
  name: string;
  href: string;
  teamHref: string;
  favorite: boolean;
  hidden: boolean;
  unread: boolean;
  notifLevel: string;
  isOwner: boolean;
  isDefault: boolean;
};

const copyUrl = (href: string) => void navigator.clipboard?.writeText(new URL(href, window.location.origin).toString());

/** Menu d'un canal, dans l'ordre de Teams (lot D2) : partagé par la liste et l'en-tête du canal. */
export function channelMenuItems(c: ChannelMenuData, start: (fn: () => Promise<unknown>) => void, push: (href: string) => void, extra: MenuItem[] = []): MenuItem[] {
  return [
    ...extra,
    {
      label: "Gérer les notifications",
      icon: Bell,
      sep: extra.length > 0,
      children: CHANNEL_NOTIF_LEVELS.map((l) => ({ label: l.label, checked: l.id === c.notifLevel, onSelect: () => start(() => setChannelNotifLevel(c.channelId, l.id)) })),
    },
    { label: c.favorite ? "Retirer des favoris" : "Ajouter aux favoris", icon: Star, onSelect: () => start(() => setChannelFavorite(c.channelId, !c.favorite)) },
    { label: c.hidden ? "Afficher" : "Masquer", icon: c.hidden ? Eye : EyeOff, onSelect: () => start(() => setChannelHidden(c.channelId, !c.hidden)) },
    c.unread
      ? { label: "Marquer comme lu", icon: CheckCheck, onSelect: () => start(() => markChannelRead(c.channelId)) }
      : { label: "Marquer comme non lu", icon: EyeOff, hidden: true, onSelect: () => {} },
    // Renommer un canal : propriétaires de l'équipe seulement (23/12/2026).
    { label: "Modifier le canal", icon: Pencil, sep: true, hidden: !c.isOwner, onSelect: () => push(`${c.href}/about#parametres`) },
    { label: "Gérer le canal", icon: Settings2, sep: !c.isOwner, onSelect: () => push(`${c.href}/about`) },
    { label: "Accéder à l’équipe", icon: Users, onSelect: () => push(c.teamHref) },
    { label: "Copier le lien", icon: Link2, onSelect: () => copyUrl(c.href) },
    {
      label: "Supprimer le canal",
      icon: Trash2,
      danger: true,
      sep: true,
      hidden: !c.isOwner || c.isDefault,
      onSelect: () => {
        if (window.confirm(`Supprimer le canal ${c.name} avec ses publications et ses fichiers ? Cette action est définitive.`)) start(() => deleteChannel(c.channelId));
      },
    },
  ];
}

function useStart() {
  const [, startT] = useTransition();
  const router = useRouter();
  const start = (fn: () => Promise<unknown>) => startT(async () => { if (await safely(fn)) router.refresh(); });
  return { start, push: (h: string) => router.push(h) };
}

/** Ligne d'un canal dans la liste : « … », clic droit et appui long (lot D2). */
export function ChannelRowMenu({ data, children }: { data: ChannelMenuData; children: React.ReactNode }) {
  const { start, push } = useStart();
  const items = channelMenuItems(data, start, push);
  return (
    <ContextArea items={items} label={`Options du canal ${data.name}`}>
      {children}
      <span className="shrink-0 opacity-0 focus-within:opacity-100 group-hover/ch:opacity-100 max-md:opacity-100 [&:has([aria-expanded=true])]:opacity-100">
        <MoreMenu label="Options du canal" items={items} className="rounded p-0.5 text-muted hover:bg-black/5 hover:text-text" />
      </span>
    </ContextArea>
  );
}

/** « … » de l'en-tête d'un canal (lot D2). */
export function ChannelHeaderMenu({ data, oldestFirst }: { data: ChannelMenuData; oldestFirst: boolean }) {
  const { start, push } = useStart();
  const items = channelMenuItems(data, start, push, [
    { label: "Consulter les nouvelles publications en bas", icon: ArrowDownToLine, checked: oldestFirst, onSelect: () => start(() => setListPref("channelOldestFirst", !oldestFirst)) },
  ]);
  return <MoreMenu label="Autres options du canal" items={items} />;
}

/** Filtre texte de la liste des équipes et canaux (Ctrl+Maj+F), insensible aux accents. */
export function TeamsFilter({ children }: { children: React.ReactNode }) {
  const [query, setQuery] = useState("");
  const root = useRef<HTMLDivElement>(null);
  const [none, setNone] = useState(false);
  useDomFilter(root, query, () => true);
  useEffect(() => {
    const t = window.setTimeout(() => setNone(!!query.trim() && ![...(root.current?.querySelectorAll<HTMLElement>("[data-row]") ?? [])].some((r) => !r.hidden)), 0);
    return () => window.clearTimeout(t);
  }, [query]);
  return (
    <>
      <ListSearch value={query} onChange={setQuery} placeholder="Filtrer les canaux" />
      {none && <p className="px-4 pb-2 text-xs text-muted">Aucun canal ne correspond.</p>}
      <div ref={root} className="contents">
        {children}
      </div>
    </>
  );
}

/** Menu d'une équipe dans la liste (lot D2) : « … », clic droit et appui long. Un membre ne voit que ce qu'il peut faire. */
export function TeamMenu({ teamId, href, name, hidden, isOwner, children }: { teamId: string; href: string; name: string; hidden: boolean; isOwner: boolean; children?: React.ReactNode }) {
  const { start, push } = useStart();
  const items: MenuItem[] = [
    { label: "Masquer tous les canaux", icon: EyeOff, onSelect: () => start(() => hideAllChannels(teamId)) },
    hidden
      ? { label: "Afficher l’équipe", icon: Eye, onSelect: () => start(() => setTeamHidden(teamId, false)) }
      : { label: "Masquer l’équipe", icon: EyeOff, onSelect: () => start(() => setTeamHidden(teamId, true)) },
    { label: "Ajouter un membre", icon: UserPlus, sep: true, hidden: !isOwner, onSelect: () => push(`${href}/settings#membres`) },
    { label: "Ajouter un canal", icon: Plus, onSelect: () => push(`${href}/new-channel`) },
    { label: isOwner ? "Gérer l’équipe" : "Membres de l’équipe", icon: Settings2, onSelect: () => push(`${href}/settings`) },
    { label: "Vue d’ensemble, membres et fichiers", icon: LayoutGrid, onSelect: () => push(href) },
    { label: "Copier le lien", icon: Link2, onSelect: () => copyUrl(href) },
    {
      label: "Quitter l’équipe",
      icon: LogOut,
      sep: true,
      onSelect: () => {
        if (window.confirm(`Quitter l’équipe ${name} ?`)) start(() => leaveTeam(teamId));
      },
    },
    {
      label: "Supprimer l’équipe",
      icon: Trash2,
      danger: true,
      hidden: !isOwner,
      onSelect: () => {
        if (window.confirm(`Supprimer l’équipe ${name}, ses canaux, publications et fichiers ? Cette action est définitive.`)) start(() => deleteTeam(teamId));
      },
    },
  ];
  const menu = (
    <span
      onClick={(e) => e.preventDefault()}
      className="opacity-0 group-hover/sum:opacity-100 focus-within:opacity-100 [&:has([aria-expanded=true])]:opacity-100 max-md:opacity-100"
    >
      <MoreMenu label={`Options de l’équipe ${name}`} items={items} className="rounded p-0.5 text-muted hover:bg-black/5 hover:text-text" />
    </span>
  );
  return children ? (
    <ContextArea as="span" className="flex min-w-0 flex-1 items-center gap-2" items={items} label={`Options de l’équipe ${name}`}>
      {children}
      {menu}
    </ContextArea>
  ) : (
    menu
  );
}
