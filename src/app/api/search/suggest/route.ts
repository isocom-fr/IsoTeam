import { NextResponse } from "next/server";
import { apiUser } from "@/lib/session";
import { db } from "@/lib/db";
import { channelVisibleWhere } from "@/lib/channel-access-rules";
import { plainText } from "@/lib/emojis";
import { searchWords } from "@/lib/search-norm";
import type { SuggestResponse } from "@/lib/api-types";

/**
 * « Messages récents » de la recherche en direct (lot D4) : GET ?q=, 5 messages au plus (canaux de mes équipes
 * et mes conversations, historique partagé respecté), sans accents ni majuscules.
 */
export async function GET(req: Request) {
  const user = await apiUser();
  if (!user) return NextResponse.json({ error: "Connectez-vous d’abord." }, { status: 401 });
  const q = (new URL(req.url).searchParams.get("q") ?? "").trim().slice(0, 100);
  const words = searchWords(q);
  if (q.length < 2 || !words.length) return NextResponse.json({ results: [] } satisfies SuggestResponse);
  const and = words.map((w) => ({ searchText: { contains: w } }));
  const limited = await db.conversationMember.findMany({ where: { userId: user.id, historyFrom: { not: null } }, select: { conversationId: true, historyFrom: true } });
  const [posts, chats] = await Promise.all([
    db.message.findMany({
      where: { deletedAt: null, kind: { not: "deleted" }, channel: { team: { memberships: { some: { userId: user.id } } }, ...channelVisibleWhere(user.id) }, AND: and },
      select: { id: true, parentId: true, body: true, createdAt: true, author: { select: { name: true } }, channel: { select: { name: true, slug: true, team: { select: { slug: true, name: true } } } } },
      orderBy: { createdAt: "desc" },
      take: 5,
    }),
    db.chatMessage.findMany({
      where: {
        deletedAt: null,
        kind: "message",
        OR: [{ conversation: { members: { some: { userId: user.id, historyFrom: null } } } }, ...limited.map((m) => ({ conversationId: m.conversationId, createdAt: { gte: m.historyFrom! } }))],
        AND: and,
      },
      select: { id: true, conversationId: true, body: true, createdAt: true, author: { select: { name: true } } },
      orderBy: { createdAt: "desc" },
      take: 5,
    }),
  ]);
  const results = [
    ...posts.map((m) => ({ id: m.id, author: m.author.name, at: m.createdAt.toISOString(), text: plainText(m.body).slice(0, 300), where: `${m.channel.team.name} › ${m.channel.name}`, href: `/t/${m.channel.team.slug}/${m.channel.slug}/fil/${m.parentId ?? m.id}#msg-${m.id}` })),
    ...chats.map((m) => ({ id: m.id, author: m.author.name, at: m.createdAt.toISOString(), text: plainText(m.body).slice(0, 300), where: "Conversation", href: `/conversations/${m.conversationId}?m=${m.id}` })),
  ]
    .sort((a, b) => b.at.localeCompare(a.at))
    .slice(0, 5);
  return NextResponse.json({ results } satisfies SuggestResponse, { headers: { "Cache-Control": "no-store" } });
}
