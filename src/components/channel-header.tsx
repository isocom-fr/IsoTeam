import { IconHash } from "@/components/icons";
import { Tabs } from "@/components/client/nav";
import { MobileBack, JoinBanner } from "@/components/team-bits";

export function ChannelHeader({
  team,
  channel,
  isMember,
  actions,
}: {
  team: { id: string; name: string; slug: string };
  channel: { name: string; slug: string; description: string | null };
  isMember: boolean;
  actions?: React.ReactNode;
}) {
  const base = `/t/${team.slug}/${channel.slug}`;
  return (
    <div className="shrink-0 border-b border-line bg-white">
      {!isMember && <JoinBanner teamId={team.id} teamName={team.name} />}
      <div className="flex items-center gap-2 px-4 pt-3 sm:px-6">
        <MobileBack href={`/t/${team.slug}`} label={team.name} />
        <IconHash width={20} height={20} className="shrink-0 text-brand" />
        <div className="min-w-0 flex-1">
          <h1 className="truncate font-display text-xl font-bold leading-tight text-ink">{channel.name}</h1>
          <p className="truncate text-xs text-muted">
            <span className="md:hidden">{team.name} · </span>
            {channel.description}
          </p>
        </div>
        {actions}
      </div>
      <div className="px-2 sm:px-4">
        <Tabs
          tabs={[
            { href: base, label: "Posts" },
            { href: `${base}/files`, label: "Files" },
            { href: `${base}/about`, label: "About" },
          ]}
        />
      </div>
    </div>
  );
}
