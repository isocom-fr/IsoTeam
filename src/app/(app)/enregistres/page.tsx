import Link from "next/link";
import { Suspense } from "react";
import { db } from "@/lib/db";
import { channelVisibleWhere } from "@/lib/channel-access-rules";
import { requireUser } from "@/lib/session";
import { conversationTitle } from "@/lib/chat";
import { plainText } from "@/lib/emojis";
import { Avatar, EmptyState, PageSkeleton } from "@/components/ui";
import { channelLabel } from "@/components/channel-header";
import { LocalTime } from "@/components/client/misc";
import { UnsaveButton } from "@/components/client/saved";

export const metadata = { title: "Éléments enregistrés" };

async function Saved() {
  const user = await requireUser();
  const teamIds = new Set((await db.membership.findMany({ where: { userId: user.id }, select: { teamId: true } })).map((m) => m.teamId));
  const saved = await db.savedItem.findMany({
    // Canal privé quitté (lot C6) : ses messages enregistrés ne s'affichent plus.
    where: { userId: user.id, OR: [{ messageId: null }, { message: { channel: channelVisibleWhere(user.id) } }] },
    orderBy: { createdAt: "desc" },
    take: 200,
    include: {
      message: { include: { author: true, parent: { select: { deletedAt: true } }, channel: { include: { team: true } } } },
      chatMessage: {
        include: {
          author: true,
          conversation: { include: { members: { include: { user: { select: { id: true, name: true, avatarColor: true } } } } } },
        },
      },
    },
  });
  // On n'affiche que ce que la personne peut encore voir : message non supprimé, équipe ou conversation toujours accessible.
  type Row = { key: string; kind: "message" | "chat"; id: string; author: { id?: string; name: string; avatarColor: string }; at: Date; text: string; where: string; href: string };
  const rows = saved.flatMap((s): Row[] => {
    const m = s.message;
    if (m && !m.deletedAt && !m.parent?.deletedAt && (teamIds.has(m.channel.teamId) || m.channel.team.visibility === "PUBLIC")) {
      return [{
        key: s.id, kind: "message", id: m.id, author: m.author, at: m.createdAt,
        text: m.subject ? `${m.subject} · ${plainText(m.body)}` : plainText(m.body),
        where: `${m.channel.team.name} › ${channelLabel(m.channel)}`,
        href: `/t/${m.channel.team.slug}/${m.channel.slug}/fil/${m.parentId ?? m.id}`,
      }];
    }
    const c = s.chatMessage;
    if (c && !c.deletedAt && c.conversation.members.some((x) => x.userId === user.id)) {
      return [{
        key: s.id, kind: "chat", id: c.id, author: c.author, at: c.createdAt,
        text: plainText(c.body),
        where: `Message : ${conversationTitle(c.conversation, user.id)}`,
        href: `/conversations/${c.conversationId}#msg-${c.id}`,
      }];
    }
    return [];
  });

  return (
    <div className="mx-auto w-full max-w-3xl p-4 sm:p-8">
      <h1 className="mb-1 font-display text-xl font-bold text-navy">Éléments enregistrés</h1>
      <p className="mb-6 text-sm text-muted">Les messages que vous avez enregistrés avec « … › Enregistrer ce message ». Vous seul les voyez.</p>
      {rows.length === 0 ? (
        <EmptyState title="Aucun élément enregistré">Ouvrez le menu « … » d’un message et choisissez « Enregistrer ce message » pour le retrouver ici.</EmptyState>
      ) : (
        <ul className="space-y-2">
          {rows.map((r) => (
            <li key={r.key} className="flex gap-3 rounded-lg bg-white p-3 shadow-[0_1px_3px_rgba(0,0,0,0.1)]">
              <Avatar id={r.author.id} name={r.author.name} color={r.author.avatarColor} size={32} />
              <Link href={r.href} className="min-w-0 flex-1">
                <span className="flex items-baseline justify-between gap-2">
                  <span className="truncate text-[13px] font-semibold">{r.author.name}</span>
                  <span className="shrink-0 text-[11.5px] text-muted"><LocalTime iso={r.at.toISOString()} mode="list" /></span>
                </span>
                <span className="line-clamp-3 text-[13.5px]">{r.text}</span>
                <span className="block truncate text-[11.5px] text-muted">{r.where}</span>
              </Link>
              <UnsaveButton kind={r.kind} id={r.id} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export default function SavedPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Saved />
    </Suspense>
  );
}
