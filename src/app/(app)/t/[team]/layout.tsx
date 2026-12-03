import Link from "next/link";
import { Suspense } from "react";
import { getTeamForUser, requireUser } from "@/lib/session";
import { Skeleton, TeamBadge } from "@/components/ui";
import { IconBack, IconFiles, IconHash, IconLock, IconPlus, IconSettings } from "@/components/icons";
import { ChannelLink } from "@/components/client/nav";

async function TeamSidebar({ params }: { params: Promise<{ team: string }> }) {
  const { team: slug } = await params;
  const user = await requireUser();
  const { team, membership } = await getTeamForUser(slug, user.id);
  const base = `/t/${team.slug}`;
  return (
    <div className="flex h-full flex-col">
      <div className="border-b border-line p-3">
        <Link href="/teams" className="mb-3 inline-flex items-center gap-1 text-xs font-medium text-muted hover:text-text">
          <IconBack width={14} height={14} /> All teams
        </Link>
        <Link href={base} className="flex items-center gap-3 rounded-lg p-1 hover:bg-black/5">
          <TeamBadge name={team.name} color={team.color} size={40} />
          <div className="min-w-0">
            <p className="flex items-center gap-1 truncate font-display text-[17px] font-bold text-ink">
              {team.name} {team.visibility === "PRIVATE" && <IconLock width={13} height={13} className="shrink-0 text-muted" />}
            </p>
            <p className="text-xs text-muted">{team._count.memberships} {team._count.memberships === 1 ? "member" : "members"}</p>
          </div>
        </Link>
      </div>
      <nav className="scrollbar-thin flex-1 space-y-5 overflow-y-auto p-3" aria-label={`${team.name} channels`}>
        <div className="space-y-0.5">
          <ChannelLink href={base} exact><span className="w-4 text-center">⌂</span> Overview</ChannelLink>
          <ChannelLink href={`${base}/files`}><IconFiles width={16} height={16} /> Team files</ChannelLink>
          {membership?.role === "OWNER" || membership ? (
            <ChannelLink href={`${base}/settings`}><IconSettings width={16} height={16} /> {membership?.role === "OWNER" ? "Manage team" : "Members"}</ChannelLink>
          ) : null}
        </div>
        <div>
          <div className="mb-1 flex items-center justify-between px-2.5">
            <p className="text-xs font-semibold uppercase tracking-wider text-muted">Channels</p>
            {membership && (
              <Link href={`${base}/new-channel`} className="rounded p-0.5 text-muted hover:bg-black/5 hover:text-text" aria-label="New channel" title="New channel">
                <IconPlus width={16} height={16} />
              </Link>
            )}
          </div>
          <div className="space-y-0.5">
            {team.channels.map((c) => (
              <ChannelLink key={c.id} href={`${base}/${c.slug}`}>
                <IconHash width={15} height={15} className="shrink-0 opacity-70" />
                <span className="truncate">{c.name}</span>
              </ChannelLink>
            ))}
          </div>
        </div>
      </nav>
    </div>
  );
}

function SidebarSkeleton() {
  return (
    <div className="space-y-3 p-4">
      <Skeleton className="h-10 w-full" />
      {[0, 1, 2, 3, 4].map((i) => <Skeleton key={i} className="h-6 w-3/4" />)}
    </div>
  );
}

export default function TeamLayout({ children, params }: LayoutProps<"/t/[team]">) {
  return (
    <div className="flex min-h-0 flex-1">
      <aside className="hidden w-64 shrink-0 border-r border-line bg-[#f1ede5] md:block lg:w-72">
        <Suspense fallback={<SidebarSkeleton />}>
          <TeamSidebar params={params} />
        </Suspense>
      </aside>
      <section className="flex min-w-0 flex-1 flex-col">{children}</section>
    </div>
  );
}
