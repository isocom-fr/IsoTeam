"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Bell as IconActivity, CalendarDays as IconCalendar, House as IconHome, MessageCircle as IconChat, Settings as IconSettings, SquareKanban as IconTasks, Users as IconTeams } from "lucide-react";
import { AppIcon, type AppLinkData } from "@/components/app-icons";
import { isGmailUrl, useMailUnread } from "@/components/client/mail-badge";
import { Popover } from "@/components/client/menu";
import { useEffect, useRef, useState } from "react";
import { MoreHorizontal } from "lucide-react";

const ITEMS = [
  { href: "/accueil", match: ["/accueil"], label: "Accueil", Icon: IconHome },
  { href: "/activite", match: ["/activite"], label: "Activité", Icon: IconActivity },
  { href: "/conversations", match: ["/conversations"], label: "Conversation", Icon: IconChat },
  { href: "/teams", match: ["/teams", "/t/"], label: "Équipes", Icon: IconTeams },
  { href: "/taches", match: ["/taches"], label: "Tâches", Icon: IconTasks },
  { href: "/agenda", match: ["/agenda"], label: "Agenda", Icon: IconCalendar },
];

function isActive(path: string, match: string[]) {
  return match.some((m) => path === m || path.startsWith(m.endsWith("/") ? m : m + "/"));
}

const ADMIN = { href: "/admin", match: ["/admin"], label: "Admin", Icon: IconSettings };

export function Badge({ n, label = "conversations non lues" }: { n: number; label?: string }) {
  if (n <= 0) return null;
  return (
    <span className="absolute -right-2 -top-1.5 min-w-[18px] rounded-full bg-coral px-1 text-center text-[10.5px] font-bold leading-[18px] text-white" aria-label={`${n} ${label}`}>
      {n > 99 ? "99+" : n}
    </span>
  );
}

export function RailNav({
  unread = 0,
  activity = 0,
  teams = 0,
  isAdmin = false,
  links = [],
  mailCounter = false,
  showNames = false,
}: {
  unread?: number;
  activity?: number;
  /** Canaux avec une mention non lue (pastille d'Équipes, lot D4) */
  teams?: number;
  isAdmin?: boolean;
  links?: AppLinkData[];
  mailCounter?: boolean;
  /** « Afficher les noms d'application » (lot D5) : sinon icônes seules, nom en info-bulle. */
  showNames?: boolean;
}) {
  const path = usePathname();
  const mail = useMailUnread(mailCounter && links.some((l) => isGmailUrl(l.url)));
  const items = isAdmin ? [...ITEMS, ADMIN] : ITEMS;
  // Raccourcis qui tiennent dans la hauteur de la barre ; les autres passent dans « … ».
  const navRef = useRef<HTMLElement>(null);
  const [fit, setFit] = useState(links.length);
  useEffect(() => {
    const nav = navRef.current;
    if (!nav) return;
    const measure = () => {
      const top = nav.querySelector<HTMLElement>("[data-rail-sep]");
      if (!top) return;
      const room = nav.clientHeight - (top.offsetTop + top.offsetHeight) - 8;
      const LINK = showNames ? 56 : 48;
      const all = Math.floor(room / LINK);
      setFit(all >= links.length ? links.length : Math.max(0, Math.floor((room - 44) / LINK)));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(nav);
    return () => ro.disconnect();
  }, [links.length, showNames]);
  const shownLinks = links.slice(0, fit);
  const moreLinks = links.slice(fit);
  const linkTile = (l: AppLinkData, inMenu = false) => {
    const count = isGmailUrl(l.url) ? mail : null;
    return (
      <a
        key={l.id}
        href={l.url}
        target="_blank"
        rel="noopener noreferrer"
        title={count ? `${l.label} : ${count} non lu${count > 1 ? "s" : ""} (nouvel onglet)` : `${l.label} (nouvel onglet)`}
        className={
          inMenu
            ? "flex items-center gap-3 rounded-md px-2 py-1.5 text-sm hover:bg-paper"
            : `rail-tile flex ${showNames ? "h-[56px]" : "h-[48px]"} w-[56px] shrink-0 flex-col items-center justify-center gap-0.5 rounded-md text-[10px] tracking-tight text-muted transition hover:bg-black/5 hover:text-navy`
        }
      >
        <span className="relative">
          <AppIcon icon={l.icon} iconUrl={l.iconUrl} />
          {count !== null && <Badge n={count} label="mails non lus" />}
        </span>
        {(inMenu || showNames) && <span className={inMenu ? "" : "max-w-full truncate px-0.5"}>{l.label}</span>}
      </a>
    );
  };
  return (
    <nav ref={navRef} className="flex h-full min-h-0 flex-col items-center gap-1 overflow-clip pt-2" aria-label="Navigation principale">
      {items.map(({ href, match, label, Icon }) => {
        const active = isActive(path, match);
        return (
          <Link prefetch={false}
            key={href}
            href={href}
            aria-current={active ? "page" : undefined}
            title={showNames ? undefined : label}
            aria-label={showNames ? undefined : label}
            className={`rail-tile relative flex w-[56px] shrink-0 flex-col items-center justify-center gap-0.5 rounded-md text-[10.5px] tracking-tight transition ${showNames ? "h-[56px]" : "h-[48px]"} ${
              active ? "bg-white font-bold text-navy shadow-sm" : "text-text/75 hover:bg-black/5 hover:text-navy"
            }`}
          >
            {/* Élément actif comme dans Teams (lot D5) : fond plus clair et trait vertical de 2 × 36 px à gauche. */}
            {active && <span className="rail-mark absolute -left-1.5 top-1/2 h-9 w-[2px] -translate-y-1/2 rounded-full bg-navy" aria-hidden />}
            <span className="relative flex">
              <Icon size={24} strokeWidth={active ? 2.25 : 1.75} aria-hidden />
              {href === "/conversations" && <Badge n={unread} />}
              {href === "/activite" && <Badge n={activity} label="notifications non lues" />}
              {href === "/teams" && <Badge n={teams} label="canaux avec une mention non lue" />}
            </span>
            {showNames && label}
          </Link>
        );
      })}
      <span data-rail-sep className={`my-1 h-px w-9 shrink-0 ${links.length ? "bg-black/10" : ""}`} aria-hidden="true" />
      {shownLinks.map((l) => linkTile(l))}
      {moreLinks.length > 0 && (
        <Popover
          label="Afficher d’autres applications"
          align="left"
          width={240}
          button={
            <span className="flex h-[44px] w-[64px] flex-col items-center justify-center rounded-md text-muted hover:bg-black/5 hover:text-navy" title="Afficher d’autres applications">
              <MoreHorizontal size={22} aria-hidden />
            </span>
          }
        >
          <p className="px-2 pb-1 text-xs font-semibold uppercase tracking-wide text-muted">Applications</p>
          {moreLinks.map((l) => linkTile(l, true))}
        </Popover>
      )}
    </nav>
  );
}

export function MobileNav({ unread = 0, activity = 0, teams = 0 }: { unread?: number; activity?: number; teams?: number }) {
  const path = usePathname();
  return (
    <nav aria-label="Navigation principale" className="fixed inset-x-0 bottom-0 z-30 flex h-14 border-t border-line bg-white md:hidden">
      {ITEMS.map(({ href, match, label, Icon }) => {
        const active = isActive(path, match);
        return (
          <Link prefetch={false}
            key={href}
            href={href}
            aria-current={active ? "page" : undefined}
            className={`flex flex-1 flex-col items-center justify-center gap-0.5 text-[11px] ${active ? "font-bold text-navy" : "text-text/75"}`}
          >
            <span className={`relative flex rounded-full px-3 py-0.5 ${active ? "bg-navy-50" : ""}`}>
              <Icon size={24} strokeWidth={active ? 2.5 : 2} aria-hidden />
              {href === "/conversations" && <Badge n={unread} />}
              {href === "/activite" && <Badge n={activity} label="notifications non lues" />}
              {href === "/teams" && <Badge n={teams} label="canaux avec une mention non lue" />}
            </span>
            {label}
          </Link>
        );
      })}
    </nav>
  );
}

export function ChannelLink({
  href,
  children,
  exact = false,
  className = "",
}: {
  href: string;
  children: React.ReactNode;
  exact?: boolean;
  className?: string;
}) {
  const path = decodeURIComponent(usePathname());
  const active = exact ? path === href : path === href || path.startsWith(href + "/");
  return (
    <Link prefetch={false}
      href={href}
      aria-current={active ? "page" : undefined}
      className={`flex items-center gap-2 rounded-md px-2 py-1.5 text-[13.5px] transition ${
        active ? "bg-white font-semibold text-navy shadow-[0_1px_2px_rgba(0,0,0,0.08)]" : "text-text hover:bg-black/[0.04]"
      } ${className}`}
    >
      {children}
    </Link>
  );
}

export function Tabs({ tabs }: { tabs: { href: string; label: string; match?: string }[] }) {
  const path = decodeURIComponent(usePathname());
  return (
    <div className="flex gap-1" role="tablist">
      {tabs.map((t) => {
        const active = path === t.href || (t.match ? path.startsWith(t.match) : false);
        return (
          <Link prefetch={false}
            key={t.href}
            href={t.href}
            role="tab"
            aria-selected={active}
            className={`relative whitespace-nowrap px-2.5 py-3 text-sm transition ${active ? "font-semibold text-navy" : "text-muted hover:text-text"}`}
          >
            {t.label}
            {active && <span className="absolute inset-x-2.5 bottom-0 h-[3px] rounded-t bg-coral" />}
          </Link>
        );
      })}
    </div>
  );
}

/** Grille « Applications » du menu de l'avatar (téléphone), avec la pastille de mails non lus sur Mail. */
export function AppLinksGrid({ links, mailCounter = false }: { links: AppLinkData[]; mailCounter?: boolean }) {
  const mail = useMailUnread(mailCounter && links.some((l) => isGmailUrl(l.url)));
  return (
    <div className="grid grid-cols-3 gap-1">
      {links.map((l) => {
        const count = isGmailUrl(l.url) ? mail : null;
        return (
          <a key={l.id} href={l.url} target="_blank" rel="noopener noreferrer" className="flex flex-col items-center gap-1 rounded-md px-1 py-2 text-xs text-text hover:bg-paper">
            <span className="relative text-navy">
              <AppIcon icon={l.icon} iconUrl={l.iconUrl} />
              {count !== null && <Badge n={count} label="mails non lus" />}
            </span>
            <span className="max-w-full truncate">{l.label}</span>
          </a>
        );
      })}
    </div>
  );
}
