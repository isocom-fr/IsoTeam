import { NextResponse } from "next/server";
import { apiUser } from "@/lib/session";
import { db } from "@/lib/db";
import { plainText } from "@/lib/emojis";
import { searchWords } from "@/lib/search-norm";

/** Recherche dans une conversation (membres seulement) : GET ?q=texte, 30 derniers résultats. */
export async function GET(req: Request, ctx: RouteContext<"/api/conversations/[id]/search">) {
  const user = await apiUser();
  if (!user) return NextResponse.json({ error: "Connectez-vous d’abord." }, { status: 401 });
  const { id } = await ctx.params;
  const q = (new URL(req.url).searchParams.get("q") ?? "").trim().slice(0, 100);
  const member = await db.conversationMember.findUnique({ where: { conversationId_userId: { conversationId: id, userId: user.id } }, select: { id: true, historyFrom: true } });
  if (!member) return NextResponse.json({ error: "Conversation introuvable." }, { status: 404 });
  const words = searchWords(q);
  if (q.length < 2 || words.length === 0) return NextResponse.json({ results: [], more: false });
  // Plus de résultats : ?avant=<id du dernier résultat affiché> (du plus récent au plus ancien).
  const avant = new URL(req.url).searchParams.get("avant");
  const cursor = avant ? await db.chatMessage.findFirst({ where: { id: avant, conversationId: id }, select: { createdAt: true } }) : null;
  const rows = await db.chatMessage.findMany({
    where: {
      conversationId: id,
      deletedAt: null,
      kind: "message",
      // Historique partagé à l'ajout : rien avant historyFrom.
      createdAt: { ...(cursor ? { lt: cursor.createdAt } : {}), ...(member.historyFrom ? { gte: member.historyFrom } : {}) },
      // Chaque mot, sans accents ni majuscules, dans le texte ou dans le nom d'une pièce jointe.
      AND: words.map((w) => ({ OR: [{ searchText: { contains: w } }, { files: { some: { searchText: { contains: w } } } }] })),
    },
    select: { id: true, body: true, createdAt: true, author: { select: { name: true } } },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: 31,
  });
  return NextResponse.json(
    { results: rows.slice(0, 30).map((r) => ({ id: r.id, author: r.author.name, at: r.createdAt.toISOString(), text: plainText(r.body).slice(0, 200), href: `/conversations/${id}?m=${r.id}` })), more: rows.length > 30 },
    { headers: { "Cache-Control": "no-store" } },
  );
}
