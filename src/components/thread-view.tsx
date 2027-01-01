import Link from "next/link";
import { canWrite } from "@/lib/channel-policy";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { canAccessChannel } from "@/lib/channel-access";
import { channelMentionItems } from "@/lib/channel-data";
import { dayLabel } from "@/lib/utils";
import { TeamBadge } from "@/components/ui";
import { IconBack } from "@/components/icons";
import { channelLabel } from "@/components/channel-header";
import { ackView, MessageItem, messageInclude, visibleTo } from "@/components/message";
import { ackSummaries } from "@/lib/acks";
import { Composer } from "@/components/client/composer";
import { ProposalSlot } from "@/components/proposals";
import { AutoRefresh, ScrollToBottom } from "@/components/client/misc";
import { plainText } from "@/lib/emojis";
import { scopeStamp } from "@/lib/changes";

/** Fil de discussion complet : publication + toutes les réponses + "Répondre dans le fil". */
export async function ThreadView({ threadId, viewerId, backHref, backLabel }: { threadId: string; viewerId: string; backHref?: string; backLabel?: string }) {
  const stamp = await scopeStamp(viewerId, `fil:${threadId}`); // avant les messages
  const include = messageInclude(viewerId);
  const root = await db.message.findUnique({
    where: { id: threadId },
    include: {
      ...include,
      channel: { include: { team: true } },
      replies: { where: visibleTo(viewerId), orderBy: { createdAt: "asc" }, include },
    },
  });
  if (!root || root.parentId || (root.deletedAt && root.deletedById !== viewerId)) notFound();
  const team = root.channel.team;
  // Lectures indépendantes lancées ensemble (audit du 23/12/2026).
  const [membership, allowed, { members, groups, items: mentions }] = await Promise.all([
    db.membership.findUnique({ where: { userId_teamId: { userId: viewerId, teamId: team.id } } }),
    canAccessChannel(root.channelId, viewerId),
    channelMentionItems(team.id, root.channel),
  ]);
  if (!membership && team.visibility === "PRIVATE") notFound();
  // Canal privé (lot C6) : fil introuvable pour qui n'en est pas membre.
  if (!allowed) notFound();
  const names = [...members.map((m) => m.name), "canal", "équipe", ...groups.map((g) => g.handle)];
  const isOwner = membership?.role === "OWNER";
  const acks = await ackSummaries([root], root.channel, { id: viewerId, canSeeDetail: (authorId) => authorId === viewerId || isOwner });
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
        <TeamBadge id={team.id} name={team.name} color={team.color} size={32} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold">{channelLabel(root.channel)} <span className="font-normal text-muted">· {team.name}</span></p>
          <p className="truncate text-xs text-muted">{root.subject || plainText(root.body).slice(0, 90)}</p>
        </div>
        <Link href={channelHref} className="btn btn-ghost shrink-0 text-navy">Accéder au canal</Link>
      </div>
      <div data-scroll className="scrollbar-thin min-h-0 flex-1 overflow-y-auto bg-paper">
        <div className="mx-auto max-w-[920px] px-3 py-4 sm:px-6">
          <article className="rounded-lg bg-white shadow-[0_1px_3px_rgba(0,0,0,0.1)]">
            <MessageItem m={{ ...root, viewerReplied: root.replies.some((r) => r.authorId === viewerId) }} viewerId={viewerId} isOwner={isOwner} isMember={!!membership} names={names} mentions={mentions} variant="root" ack={ackView(acks.get(root.id), root.authorId, viewerId)} />
            {!root.deletedAt && root.replies.map((r, i) => {
              const label = days[i + 1];
              const sep = label !== days[i];
              return (
                <div key={r.id} className="border-t border-line">
                  {sep && (
                    <p className="-mb-1 px-5 pt-2 text-center text-[12px] text-muted">{label}</p>
                  )}
                  <MessageItem m={r} viewerId={viewerId} isOwner={isOwner} isMember={!!membership} names={names} mentions={mentions} />
                </div>
              );
            })}
          </article>
          <ScrollToBottom dep={`${root.replies.at(-1)?.id ?? root.id}`} />
        </div>
      </div>
      {membership && !root.deletedAt && (
        <div className="shrink-0 border-t border-line bg-paper px-3 py-3 sm:px-6">
          <div className="mx-auto max-w-[920px]">
            {canWrite(root.channel, membership.role, true) ? (
              <>
                <ProposalSlot userId={viewerId} where={{ channelId: root.channelId, parentId: root.id }} />
                <Composer channelId={root.channelId} parentId={root.id} mentions={mentions} placeholder="Répondre dans le fil" />
              </>
            ) : (
              <p className="text-center text-sm text-muted">Canal modéré : seuls les propriétaires de l’équipe peuvent répondre.</p>
            )}
          </div>
        </div>
      )}
      <AutoRefresh scope={`fil:${root.id}`} stamp={stamp} />
    </div>
  );
}
