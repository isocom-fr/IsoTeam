import { NextResponse } from "next/server";
import { apiUser } from "@/lib/session";
import { db } from "@/lib/db";
import { channelVisibleWhere } from "@/lib/channel-access-rules";
import { conversationTitle } from "@/lib/chat";
import type { QuickRecent, QuickResponse } from "@/lib/api-types";

/** Données de la recherche rapide (Ctrl+K) : canaux de mes équipes, mes conversations, les personnes. */
export async function GET() {
  const me = await apiUser();
  if (!me) return NextResponse.json({ error: "Connectez-vous d’abord." }, { status: 401 });
  const [channels, convs, people] = await Promise.all([
    db.channel.findMany({
      where: { team: { memberships: { some: { userId: me.id } } }, ...channelVisibleWhere(me.id) },
      select: { name: true, slug: true, team: { select: { name: true, slug: true } } },
      orderBy: [{ team: { name: "asc" } }, { name: "asc" }],
      take: 500,
    }),
    db.conversation.findMany({
      where: { members: { some: { userId: me.id } } },
      include: { members: { include: { user: { select: { id: true, name: true, avatarColor: true } } } } },
      orderBy: { lastMessageAt: "desc" },
      take: 100,
    }),
    db.user.findMany({ where: { active: true, id: { not: me.id } }, select: { id: true, name: true, title: true, avatarColor: true }, orderBy: { name: "asc" }, take: 500 }),
  ]);
  // Personnes récentes (lot D4) : interlocuteurs des dernières conversations à deux.
  const recent: QuickRecent[] = [];
  for (const c of convs) {
    if (c.isGroup) continue;
    const o = c.members.find((m) => m.userId !== me.id)?.user;
    if (o && !recent.some((r) => r.id === o.id)) recent.push({ id: o.id, name: o.name, color: o.avatarColor });
    if (recent.length >= 8) break;
  }
  return NextResponse.json(
    {
      recent,
      items: [
        ...convs.map((c) => ({ kind: "conversation" as const, label: conversationTitle(c, me.id), hint: "Conversation", href: `/conversations/${c.id}` })),
        ...channels.map((c) => ({ kind: "canal" as const, label: c.name, hint: c.team.name, href: `/t/${c.team.slug}/${c.slug}` })),
        ...people.map((p) => ({ kind: "personne" as const, label: p.name, hint: p.title ?? "Envoyer un message", href: `/conversations/new?avec=${p.id}` })),
      ],
    } satisfies QuickResponse,
    { headers: { "Cache-Control": "no-store" } },
  );
}
