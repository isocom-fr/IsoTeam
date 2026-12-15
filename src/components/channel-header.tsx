import Link from "next/link";
import { TeamBadge } from "@/components/ui";
import { IconSettings } from "@/components/icons";
import { MobileBack, JoinBanner } from "@/components/team-bits";
import { FollowChannelButton } from "@/components/client/follow-channel";
import { MuteToggle } from "@/components/client/lotb";
import { Files } from "lucide-react";

export function channelLabel(c: { name: string; isDefault?: boolean }) {
  return c.isDefault ? "Général" : c.name;
}

export function ChannelHeader({
  team,
  channel,
  isMember,
  following,
  muted,
  actions,
}: {
  team: { id: string; name: string; slug: string; color: string };
  channel: { id: string; name: string; slug: string; description: string | null; isDefault: boolean };
  isMember: boolean;
  /** Canal suivi par la personne (bouton affiché pour les membres) */
  following?: boolean;
  /** Sourdine du canal (bouton affiché pour les membres) */
  muted?: boolean;
  actions?: React.ReactNode;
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
          {actions}
          {isMember && following !== undefined && <FollowChannelButton channelId={channel.id} following={following} />}
          {isMember && muted !== undefined && <MuteToggle kind="channel" id={channel.id} muted={muted} />}
          <Link
            href={`/t/${team.slug}/${channel.slug}/files`}
            className="inline-flex items-center gap-1.5 rounded px-2 py-1.5 text-sm text-muted hover:bg-black/5 hover:text-navy"
            aria-label="Fichiers du canal"
            title="Fichiers du canal"
          >
            <Files size={18} strokeWidth={1.75} aria-hidden />
            <span className="hidden sm:inline">Fichiers</span>
          </Link>
          {isMember && (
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
    </div>
  );
}
