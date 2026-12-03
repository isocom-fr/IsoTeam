"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { IconFiles, IconTeams } from "@/components/icons";

const ITEMS = [
  { href: "/teams", match: ["/teams", "/t/"], label: "Teams", Icon: IconTeams },
  { href: "/files", match: ["/files"], label: "Files", Icon: IconFiles },
];

function isActive(path: string, match: string[]) {
  return match.some((m) => path === m || path.startsWith(m.endsWith("/") ? m : m + "/") || path.startsWith(m));
}

export function RailNav() {
  const path = usePathname();
  return (
    <nav className="flex flex-col items-center gap-1" aria-label="Main">
      {ITEMS.map(({ href, match, label, Icon }) => {
        const active = isActive(path, match);
        return (
          <Link
            key={href}
            href={href}
            aria-current={active ? "page" : undefined}
            className={`flex w-14 flex-col items-center gap-1 rounded-lg py-2 text-[11px] font-medium transition ${
              active ? "bg-white/12 text-white" : "text-white/60 hover:bg-white/8 hover:text-white"
            }`}
          >
            <Icon width={22} height={22} />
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
    <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-30 flex h-14 border-t border-line bg-white md:hidden">
      {ITEMS.map(({ href, match, label, Icon }) => {
        const active = isActive(path, match);
        return (
          <Link
            key={href}
            href={href}
            aria-current={active ? "page" : undefined}
            className={`flex flex-1 flex-col items-center justify-center gap-0.5 text-[11px] font-medium ${active ? "text-brand" : "text-muted"}`}
          >
            <Icon width={22} height={22} />
            {label}
          </Link>
        );
      })}
    </nav>
  );
}

export function ChannelLink({ href, children, exact = false }: { href: string; children: React.ReactNode; exact?: boolean }) {
  const path = decodeURIComponent(usePathname());
  const active = exact ? path === href : path === href || path.startsWith(href + "/");
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={`flex items-center gap-2 rounded-md px-2.5 py-1.5 text-sm transition ${
        active ? "bg-white font-semibold text-brand shadow-sm" : "text-text/80 hover:bg-black/5"
      }`}
    >
      {children}
    </Link>
  );
}

export function Tabs({ tabs }: { tabs: { href: string; label: string }[] }) {
  const path = decodeURIComponent(usePathname());
  return (
    <div className="flex gap-1" role="tablist">
      {tabs.map((t) => {
        const active = path === t.href;
        return (
          <Link
            key={t.href}
            href={t.href}
            role="tab"
            aria-selected={active}
            className={`border-b-2 px-3 py-2 text-sm font-medium transition ${active ? "border-brand text-brand" : "border-transparent text-muted hover:text-text"}`}
          >
            {t.label}
          </Link>
        );
      })}
    </div>
  );
}
