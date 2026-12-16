import "server-only";
import { db } from "@/lib/db";
import { channelVisibleWhere } from "@/lib/channel-access-rules";
import { conversationTitle } from "@/lib/chat";
import { plainText } from "@/lib/emojis";
import { channelLabel } from "@/components/channel-header";

export type SavedRow = { key: string; kind: "message" | "chat"; id: string; author: { id?: string; name: string; avatarColor: string }; at: Date; text: string; where: string; href: string };

/** Éléments enregistrés encore visibles (message non supprimé, équipe ou conversation toujours accessible). */
export async function loadSaved(user: { id: string }, take = 200): Promise<SavedRow[]> {
  const teamIds = new Set((await db.membership.findMany({ where: { userId: user.id }, select: { teamId: true } })).map((m) => m.teamId));
  const saved = await db.savedItem.findMany({
    // Canal privé quitté (lot C6) : ses messages enregistrés ne s'affichent plus.
    where: { userId: user.id, OR: [{ messageId: null }, { message: { channel: channelVisibleWhere(user.id) } }] },
    orderBy: { createdAt: "desc" },
    take,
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
  const rows = saved.flatMap((s): SavedRow[] => {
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

  return rows;
}
