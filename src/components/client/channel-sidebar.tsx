"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { markChannelRead, setChannelFavorite, setChannelHidden } from "@/lib/channel-actions";
import { setTeamHidden } from "@/lib/list-actions";
import { MoreMenu } from "@/components/client/message-actions";
import { ListSearch, useDomFilter } from "@/components/client/list-filter";
import { Eye, EyeOff, LayoutGrid } from "lucide-react";
import { IconCheck, IconEye, IconEyeOff, IconLink, IconMore, IconStar } from "@/components/icons";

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

/** Menu « … » d'un canal dans la liste : favori, masquer, marquer comme lu, copier le lien. */
export function ChannelRowMenu({
  channelId,
  href,
  favorite,
  hidden,
  unread,
}: {
  channelId: string;
  href: string;
  favorite: boolean;
  hidden: boolean;
  unread: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [pending, start] = useTransition();
  const router = useRouter();
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const run = (fn: () => Promise<unknown>) => () =>
    start(async () => {
      await fn();
      setOpen(false);
      router.refresh();
    });

  const item = "flex w-full items-center gap-2.5 px-3 py-2 text-left text-[13px] text-text hover:bg-black/[0.05] disabled:opacity-50";
  return (
    <div ref={ref} className="relative shrink-0">
      <button
        type="button"
        aria-label="Options du canal"
        aria-expanded={open}
        aria-haspopup="menu"
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setOpen(!open);
        }}
        className="rounded p-0.5 text-muted opacity-0 hover:bg-black/5 hover:text-text focus:opacity-100 group-hover/ch:opacity-100 aria-expanded:opacity-100"
      >
        <IconMore width={16} height={16} />
      </button>
      {open && (
        <div role="menu" className="absolute right-0 top-full z-40 mt-1 w-56 overflow-hidden rounded-lg border border-line bg-white py-1 shadow-xl">
          <button role="menuitem" type="button" disabled={pending} className={item} onClick={run(() => setChannelFavorite(channelId, !favorite))}>
            <IconStar width={16} height={16} className={favorite ? "fill-current text-orange" : "text-muted"} />
            {favorite ? "Retirer des favoris" : "Ajouter aux favoris"}
          </button>
          <button role="menuitem" type="button" disabled={pending} className={item} onClick={run(() => setChannelHidden(channelId, !hidden))}>
            {hidden ? <IconEye width={16} height={16} className="text-muted" /> : <IconEyeOff width={16} height={16} className="text-muted" />}
            {hidden ? "Afficher" : "Masquer"}
          </button>
          {unread && (
            <button role="menuitem" type="button" disabled={pending} className={item} onClick={run(() => markChannelRead(channelId))}>
              <IconCheck width={16} height={16} className="text-muted" />
              Marquer comme lu
            </button>
          )}
          <button
            role="menuitem"
            type="button"
            className={item}
            onClick={() => {
              navigator.clipboard
                ?.writeText(new URL(href, window.location.origin).toString())
                .then(() => {
                  setCopied(true);
                  setTimeout(() => {
                    setCopied(false);
                    setOpen(false);
                  }, 900);
                })
                .catch(() => {});
            }}
          >
            <IconLink width={16} height={16} className="text-muted" />
            {copied ? "Lien copié" : "Copier le lien"}
          </button>
        </div>
      )}
    </div>
  );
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

/** Menu « … » d'une équipe dans la liste : vue d'ensemble, masquer / afficher. */
export function TeamMenu({ teamId, href, name, hidden }: { teamId: string; href: string; name: string; hidden: boolean }) {
  const router = useRouter();
  const [, start] = useTransition();
  return (
    <span
      onClick={(e) => e.preventDefault()}
      className="opacity-0 group-hover/sum:opacity-100 focus-within:opacity-100 [&:has([aria-expanded=true])]:opacity-100 max-md:opacity-100"
    >
      <MoreMenu
        label={`Options de l’équipe ${name}`}
        items={[
          { label: "Vue d’ensemble, membres et fichiers", icon: LayoutGrid, onSelect: () => router.push(href) },
          hidden
            ? { label: "Afficher l’équipe", icon: Eye, onSelect: () => start(() => setTeamHidden(teamId, false)) }
            : { label: "Masquer l’équipe", icon: EyeOff, onSelect: () => start(() => setTeamHidden(teamId, true)) },
        ]}
      />
    </span>
  );
}
