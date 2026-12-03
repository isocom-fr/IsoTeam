import { TeamBadge } from "@/components/ui";
import { Tabs } from "@/components/client/nav";
import { MobileBack, JoinBanner } from "@/components/team-bits";

export function channelLabel(c: { name: string; isDefault?: boolean }) {
  return c.isDefault ? "Général" : c.name;
}

export function ChannelHeader({
  team,
  channel,
  isMember,
  actions,
}: {
  team: { id: string; name: string; slug: string; color: string };
  channel: { name: string; slug: string; description: string | null; isDefault: boolean };
  isMember: boolean;
  actions?: React.ReactNode;
}) {
  const base = `/t/${team.slug}/${channel.slug}`;
  return (
    <div className="shrink-0 border-b border-line bg-white">
      {!isMember && <JoinBanner teamId={team.id} teamName={team.name} />}
      <div className="flex flex-wrap items-center gap-x-4 px-3 sm:px-5">
        <div className="flex min-w-0 items-center gap-2.5 py-2">
          <MobileBack href={`/t/${team.slug}`} label={team.name} />
          <TeamBadge name={team.name} color={team.color} size={32} />
          <div className="min-w-0">
            <h1 className="truncate font-display text-[17px] font-semibold leading-tight text-text" title={channel.description ?? undefined}>
              {channelLabel(channel)}
            </h1>
            <p className="truncate text-xs text-muted">{team.name}</p>
          </div>
        </div>
        <Tabs
          tabs={[
            { href: base, label: "Publications", match: `${base}/fil/` },
            { href: `${base}/files`, label: "Fichiers" },
            { href: `${base}/about`, label: "À propos" },
          ]}
        />
        {actions && <div className="ml-auto">{actions}</div>}
      </div>
    </div>
  );
}
