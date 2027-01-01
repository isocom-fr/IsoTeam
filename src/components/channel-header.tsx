import { colorEmoji } from "@/lib/emoji";
import Link from "next/link";
import { TeamBadge } from "@/components/ui";
import { IconSettings } from "@/components/icons";
import { MobileBack, JoinBanner } from "@/components/team-bits";
import { ChannelNotifMenu } from "@/components/client/follow-channel";
import { ChannelSearch } from "@/components/client/conversation-tools";
import { ChannelHeaderMenu, type ChannelMenuData } from "@/components/client/channel-sidebar";

export function channelLabel(c: { name: string; isDefault?: boolean }) {
  // Symboles émoji (⚠…) en couleur, comme dans Teams (lot G).
  return c.isDefault ? "Général" : colorEmoji(c.name);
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
  channel: { id: string; name: string; slug: string; description: string | null; isDefault: boolean; visibility?: string };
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
    <div className="shrink-0 border-b border-line bg-canvas">
      {!isMember && <JoinBanner teamId={team.id} teamName={team.name} />}
      <div className="flex flex-wrap items-center gap-x-4 px-3 sm:px-5">
        <div className="flex h-[60px] min-w-0 items-center gap-2.5">
          <MobileBack href={`/t/${team.slug}`} label={team.name} />
          <TeamBadge id={team.id} name={team.name} color={team.color} size={32} />
          <div className="min-w-0">
            <h1 className="truncate text-[18px] font-bold leading-tight text-text" title={channel.description ?? undefined}>
              {channelLabel(channel)}
              {channel.visibility === "private" && <span className="ml-1.5 align-middle text-sm" title="Canal privé : visible des seuls membres choisis" aria-label="Canal privé">🔒</span>}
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
            <Link prefetch={false}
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
      <nav className="flex gap-5 px-3 text-[14px] sm:px-5" aria-label="Onglets du canal">
        {(
          [
            ["publications", "Publications", `/t/${team.slug}/${channel.slug}`],
            ["fichiers", "Fichiers", `/t/${team.slug}/${channel.slug}/files`],
          ] as const
        ).map(([k, label, h]) => (
          <Link prefetch={false} key={k} href={h} aria-current={tab === k ? "page" : undefined} className={`-mb-px border-b-[3px] pb-2 pt-1 ${tab === k ? "border-navy font-semibold text-text" : "border-transparent text-muted hover:text-text"}`}>
            {label}
          </Link>
        ))}
      </nav>
    </div>
  );
}
