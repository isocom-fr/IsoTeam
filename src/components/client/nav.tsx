"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Bell as IconActivity, CalendarDays as IconCalendar, MessageCircle as IconChat, Settings as IconSettings, SquareKanban as IconTasks, Users as IconTeams } from "lucide-react";
import { AppIcon, type AppLinkData } from "@/components/app-icons";
import { isGmailUrl, useMailUnread } from "@/components/client/mail-badge";

const ITEMS = [
  { href: "/activite", match: ["/activite"], label: "Notifications", Icon: IconActivity },
  { href: "/conversations", match: ["/conversations"], label: "Messages", Icon: IconChat },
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
  isAdmin = false,
  links = [],
  mailCounter = false,
}: {
  unread?: number;
  activity?: number;
  isAdmin?: boolean;
  links?: AppLinkData[];
  mailCounter?: boolean;
}) {
  const path = usePathname();
  const mail = useMailUnread(mailCounter && links.some((l) => isGmailUrl(l.url)));
  const items = isAdmin ? [...ITEMS, ADMIN] : ITEMS;
  return (
    <nav className="flex flex-col items-center gap-1 pt-2" aria-label="Navigation principale">
      {items.map(({ href, match, label, Icon }) => {
        const active = isActive(path, match);
        return (
          <Link
            key={href}
            href={href}
            aria-current={active ? "page" : undefined}
            className={`relative flex w-[64px] flex-col items-center gap-0.5 rounded-md py-1.5 text-[10.5px] tracking-tight transition ${
              active ? "font-bold text-navy" : "text-text/75 hover:bg-black/5 hover:text-navy"
            }`}
          >
            {active && <span className="absolute left-[-4px] top-1.5 bottom-1.5 w-1 rounded-full bg-navy" />}
            <span className={`relative flex rounded-lg px-2.5 py-1 ${active ? "bg-navy-50" : ""}`}>
              <Icon size={24} strokeWidth={active ? 2.5 : 2} aria-hidden />
              {href === "/conversations" && <Badge n={unread} />}
              {href === "/activite" && <Badge n={activity} label="notifications non lues" />}
            </span>
            {label}
          </Link>
        );
      })}
      {links.length > 0 && <span className="my-1 h-px w-9 bg-black/10" aria-hidden="true" />}
      {links.map((l) => {
        const count = isGmailUrl(l.url) ? mail : null;
        return (
          <a
            key={l.id}
            href={l.url}
            target="_blank"
            rel="noopener noreferrer"
            title={count ? `${l.label} : ${count} non lu${count > 1 ? "s" : ""} (nouvel onglet)` : `${l.label} (nouvel onglet)`}
            className="flex w-[64px] flex-col items-center gap-0.5 rounded-md py-2 text-[10px] tracking-tight text-muted transition hover:bg-black/5 hover:text-navy"
          >
            <span className="relative">
              <AppIcon icon={l.icon} iconUrl={l.iconUrl} />
              {count !== null && <Badge n={count} label="mails non lus" />}
            </span>
            <span className="max-w-full truncate px-0.5">{l.label}</span>
          </a>
        );
      })}
    </nav>
  );
}

export function MobileNav({ unread = 0, activity = 0 }: { unread?: number; activity?: number }) {
  const path = usePathname();
  return (
    <nav aria-label="Navigation principale" className="fixed inset-x-0 bottom-0 z-30 flex h-14 border-t border-line bg-white md:hidden">
      {ITEMS.map(({ href, match, label, Icon }) => {
        const active = isActive(path, match);
        return (
          <Link
            key={href}
            href={href}
            aria-current={active ? "page" : undefined}
            className={`flex flex-1 flex-col items-center justify-center gap-0.5 text-[11px] ${active ? "font-bold text-navy" : "text-text/75"}`}
          >
            <span className={`relative flex rounded-full px-3 py-0.5 ${active ? "bg-navy-50" : ""}`}>
              <Icon size={24} strokeWidth={active ? 2.5 : 2} aria-hidden />
              {href === "/conversations" && <Badge n={unread} />}
              {href === "/activite" && <Badge n={activity} label="notifications non lues" />}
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
    <Link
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
          <Link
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
