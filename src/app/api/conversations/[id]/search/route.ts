import { NextResponse } from "next/server";
import { apiUser } from "@/lib/session";
import { db } from "@/lib/db";
import { plainText } from "@/lib/emojis";

/** Recherche dans une conversation (membres seulement) : GET ?q=texte, 30 derniers résultats. */
export async function GET(req: Request, ctx: RouteContext<"/api/conversations/[id]/search">) {
  const user = await apiUser();
  if (!user) return NextResponse.json({ error: "Connectez-vous d’abord." }, { status: 401 });
  const { id } = await ctx.params;
  const q = (new URL(req.url).searchParams.get("q") ?? "").trim().slice(0, 100);
  const member = await db.conversationMember.findUnique({ where: { conversationId_userId: { conversationId: id, userId: user.id } }, select: { id: true } });
  if (!member) return NextResponse.json({ error: "Conversation introuvable." }, { status: 404 });
  if (q.length < 2) return NextResponse.json({ results: [] });
  const rows = await db.chatMessage.findMany({
    where: {
      conversationId: id,
      deletedAt: null,
      OR: [{ body: { contains: q, mode: "insensitive" } }, { files: { some: { name: { contains: q, mode: "insensitive" } } } }],
    },
    select: { id: true, body: true, createdAt: true, author: { select: { name: true } } },
    orderBy: { createdAt: "desc" },
    take: 30,
  });
  return NextResponse.json(
    { results: rows.map((r) => ({ id: r.id, author: r.author.name, at: r.createdAt.toISOString(), text: plainText(r.body).slice(0, 200) })) },
    { headers: { "Cache-Control": "no-store" } },
  );
}
