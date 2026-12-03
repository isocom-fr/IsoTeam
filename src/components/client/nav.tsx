"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { IconActivity, IconFiles, IconTeams } from "@/components/icons";

const ITEMS = [
  { href: "/activite", match: ["/activite"], label: "Activité", Icon: IconActivity },
  { href: "/teams", match: ["/teams", "/t/"], label: "Équipes", Icon: IconTeams },
  { href: "/files", match: ["/files"], label: "Fichiers", Icon: IconFiles },
];

function isActive(path: string, match: string[]) {
  return match.some((m) => path === m || path.startsWith(m.endsWith("/") ? m : m + "/"));
}

export function RailNav() {
  const path = usePathname();
  return (
    <nav className="flex flex-col items-center gap-1 pt-2" aria-label="Navigation principale">
      {ITEMS.map(({ href, match, label, Icon }) => {
        const active = isActive(path, match);
        return (
          <Link
            key={href}
            href={href}
            aria-current={active ? "page" : undefined}
            className={`relative flex w-[60px] flex-col items-center gap-0.5 rounded-md py-2 text-[10.5px] transition ${
              active ? "font-semibold text-navy" : "text-muted hover:bg-black/5 hover:text-navy"
            }`}
          >
            {active && <span className="absolute left-[-4px] top-2 bottom-2 w-[3px] rounded-full bg-coral" />}
            <Icon width={22} height={22} strokeWidth={active ? 2.2 : 1.7} />
            {label}
          </Link>
        );
      })}
    </nav>
  );
}

export function MobileNav() {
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
            className={`flex flex-1 flex-col items-center justify-center gap-0.5 text-[11px] ${active ? "font-semibold text-navy" : "text-muted"}`}
          >
            <Icon width={22} height={22} />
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
            className={`relative px-2.5 py-3 text-sm transition ${active ? "font-semibold text-navy" : "text-muted hover:text-text"}`}
          >
            {t.label}
            {active && <span className="absolute inset-x-2.5 bottom-0 h-[3px] rounded-t bg-coral" />}
          </Link>
        );
      })}
    </div>
  );
}
