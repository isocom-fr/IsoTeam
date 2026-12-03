import { Suspense } from "react";
import Link from "next/link";
import { logout } from "@/lib/actions";
import { requireUser } from "@/lib/session";
import { LogoMark } from "@/components/logo";
import { Avatar } from "@/components/ui";
import { MobileNav, RailNav } from "@/components/client/nav";

async function UserMenu({ placement }: { placement: "rail" | "top" }) {
  const user = await requireUser();
  return (
    <details className="group relative">
      <summary className="flex cursor-pointer list-none items-center rounded-full ring-offset-2 focus-visible:ring-2 [&::-webkit-details-marker]:hidden" aria-label="Account menu">
        <Avatar name={user.name} color={user.avatarColor} size={placement === "rail" ? 36 : 32} />
      </summary>
      <div className={`absolute z-40 w-60 rounded-xl border border-line bg-white p-2 text-text shadow-lg ${placement === "rail" ? "bottom-0 left-12" : "right-0 top-10"}`}>
        <div className="flex items-center gap-3 border-b border-line px-2 pb-3 pt-1">
          <Avatar name={user.name} color={user.avatarColor} size={36} />
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold">{user.name}</p>
            <p className="truncate text-xs text-muted">{user.email}</p>
          </div>
        </div>
        <form action={logout} className="pt-1">
          <button className="w-full rounded-md px-2 py-2 text-left text-sm hover:bg-paper">Sign out</button>
        </form>
      </div>
    </details>
  );
}

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex h-dvh overflow-hidden">
      <aside className="hidden w-[72px] shrink-0 flex-col items-center justify-between bg-ink py-3 md:flex">
        <div className="flex flex-col items-center gap-4">
          <Link href="/teams" aria-label="IsoTeams home"><LogoMark size={34} /></Link>
          <Suspense fallback={<div className="h-28 w-14" />}>
            <RailNav />
          </Suspense>
        </div>
        <Suspense fallback={<span className="h-9 w-9 rounded-full bg-white/10" />}>
          <UserMenu placement="rail" />
        </Suspense>
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-12 shrink-0 items-center justify-between border-b border-line bg-ink px-3 md:hidden">
          <Link href="/teams" className="flex items-center gap-2">
            <LogoMark size={26} />
            <span className="font-display text-lg font-bold text-white">IsoTeams</span>
          </Link>
          <Suspense fallback={<span className="h-8 w-8 rounded-full bg-white/10" />}>
            <UserMenu placement="top" />
          </Suspense>
        </header>
        <div className="flex min-h-0 flex-1 flex-col overflow-y-auto pb-14 md:pb-0">{children}</div>
      </div>
      <Suspense fallback={null}>
        <MobileNav />
      </Suspense>
    </div>
  );
}
