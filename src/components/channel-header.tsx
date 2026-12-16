import Link from "next/link";
import { TeamBadge } from "@/components/ui";
import { IconSettings } from "@/components/icons";
import { MobileBack, JoinBanner } from "@/components/team-bits";
import { ChannelNotifMenu } from "@/components/client/follow-channel";
import { ChannelSearch } from "@/components/client/conversation-tools";
import { ChannelHeaderMenu, type ChannelMenuData } from "@/components/client/channel-sidebar";

export function channelLabel(c: { name: string; isDefault?: boolean }) {
  return c.isDefault ? "Général" : c.name;
}

export function ChannelHeader({
  team,
  channel,
  isMember,
  notifLevel,
  actions,
  menu,
  tab,
}: {
  team: { id: string; name: string; slug: string; color: string };
  channel: { id: string; name: string; slug: string; description: string | null; isDefault: boolean };
  isMember: boolean;
  /** Notifications du canal pour la personne (menu affiché pour les membres) */
  notifLevel?: string;
  actions?: React.ReactNode;
  /** « … » de l'en-tête (lot D2) : remplace la cloche et la roue, qui passent dans le menu. */
  menu?: ChannelMenuData & { oldestFirst: boolean };
  /** Onglets Publications / Fichiers (lot D3) */
  tab?: "publications" | "fichiers";
}) {
  return (
    <div className="shrink-0 border-b border-line bg-white">
      {!isMember && <JoinBanner teamId={team.id} teamName={team.name} />}
      <div className="flex flex-wrap items-center gap-x-4 px-3 sm:px-5">
        <div className="flex min-w-0 items-center gap-2.5 py-2">
          <MobileBack href={`/t/${team.slug}`} label={team.name} />
          <TeamBadge id={team.id} name={team.name} color={team.color} size={32} />
          <div className="min-w-0">
            <h1 className="truncate font-display text-[17px] font-semibold leading-tight text-text" title={channel.description ?? undefined}>
              {channelLabel(channel)}
            </h1>
            <p className="truncate text-xs text-muted">{team.name}</p>
          </div>
        </div>
        <div className="ml-auto flex items-center gap-1">
          <ChannelSearch channelId={channel.id} />
          {actions}
          {!menu && isMember && notifLevel !== undefined && <ChannelNotifMenu channelId={channel.id} level={notifLevel} />}
          {menu && <ChannelHeaderMenu data={menu} oldestFirst={menu.oldestFirst} />}
          {!menu && isMember && (
            <Link
              href={`/t/${team.slug}/${channel.slug}/about`}
              className="rounded p-1.5 text-muted hover:bg-black/5 hover:text-navy"
              aria-label="Paramètres du canal"
              title="Paramètres du canal"
            >
              <IconSettings width={18} height={18} />
            </Link>
          )}
        </div>
      </div>
      <nav className="flex gap-4 px-3 text-sm sm:px-5" aria-label="Onglets du canal">
        {(
          [
            ["publications", "Publications", `/t/${team.slug}/${channel.slug}`],
            ["fichiers", "Fichiers", `/t/${team.slug}/${channel.slug}/files`],
          ] as const
        ).map(([k, label, h]) => (
          <Link key={k} href={h} aria-current={tab === k ? "page" : undefined} className={`-mb-px border-b-2 py-2 ${tab === k ? "border-navy font-semibold text-navy" : "border-transparent text-muted hover:text-text"}`}>
            {label}
          </Link>
        ))}
      </nav>
    </div>
  );
}
