import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { teamMembers } from "@/lib/channel-data";
import { dayLabel } from "@/lib/utils";
import { TeamBadge } from "@/components/ui";
import { IconBack } from "@/components/icons";
import { channelLabel } from "@/components/channel-header";
import { MessageItem, messageInclude } from "@/components/message";
import { Composer } from "@/components/client/composer";
import { AutoRefresh, ScrollToBottom } from "@/components/client/misc";
import { plainText } from "@/lib/emojis";

/** Fil de discussion complet : publication + toutes les réponses + "Répondre dans le thread". */
export async function ThreadView({ threadId, viewerId, backHref, backLabel }: { threadId: string; viewerId: string; backHref?: string; backLabel?: string }) {
  const root = await db.message.findUnique({
    where: { id: threadId },
    include: {
      ...messageInclude,
      channel: { include: { team: true } },
      replies: { orderBy: { createdAt: "asc" }, include: messageInclude },
    },
  });
  if (!root || root.parentId) notFound();
  const team = root.channel.team;
  const membership = await db.membership.findUnique({ where: { userId_teamId: { userId: viewerId, teamId: team.id } } });
  if (!membership && team.visibility === "PRIVATE") notFound();
  const members = await teamMembers(team.id);
  const names = members.map((m) => m.name);
  const isOwner = membership?.role === "OWNER";
  const channelHref = `/t/${team.slug}/${root.channel.slug}`;
  const days = [root, ...root.replies].map((m) => dayLabel(m.createdAt));

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex shrink-0 items-center gap-3 border-b border-line bg-white px-3 py-2 sm:px-5">
        {backHref && (
          <Link href={backHref} className="rounded p-1 text-muted hover:bg-black/5 md:hidden" aria-label={backLabel ?? "Retour"}>
            <IconBack width={20} height={20} />
          </Link>
        )}
        <TeamBadge name={team.name} color={team.color} size={32} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold">{channelLabel(root.channel)} <span className="font-normal text-muted">· {team.name}</span></p>
          <p className="truncate text-xs text-muted">{root.subject || plainText(root.body).slice(0, 90)}</p>
        </div>
        <Link href={channelHref} className="btn btn-ghost shrink-0 text-navy">Accéder au canal</Link>
      </div>
      <div data-scroll className="scrollbar-thin min-h-0 flex-1 overflow-y-auto bg-paper">
        <div className="mx-auto max-w-[920px] px-3 py-4 sm:px-6">
          <article className="overflow-hidden rounded-lg bg-white shadow-[0_1px_3px_rgba(0,0,0,0.1)]">
            <MessageItem m={root} viewerId={viewerId} isOwner={isOwner} isMember={!!membership} names={names} variant="root" />
            {root.replies.map((r, i) => {
              const label = days[i + 1];
              const sep = label !== days[i];
              return (
                <div key={r.id} className="border-t border-line">
                  {sep && (
                    <div className="-mb-1 flex items-center gap-3 px-5 pt-2 text-xs text-muted">
                      <span className="h-px flex-1 bg-line" />
                      {label}
                      <span className="h-px flex-1 bg-line" />
                    </div>
                  )}
                  <MessageItem m={r} viewerId={viewerId} isOwner={isOwner} isMember={!!membership} names={names} />
                </div>
              );
            })}
          </article>
          <ScrollToBottom dep={`${root.replies.at(-1)?.id ?? root.id}`} />
        </div>
      </div>
      {membership && (
        <div className="shrink-0 border-t border-line bg-paper px-3 py-3 sm:px-6">
          <div className="mx-auto max-w-[920px]">
            <Composer channelId={root.channelId} parentId={root.id} members={members} placeholder="Répondre dans le thread" />
          </div>
        </div>
      )}
      <AutoRefresh ms={10000} />
    </div>
  );
}
