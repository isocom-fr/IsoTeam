import { NextResponse } from "next/server";
import { apiUser } from "@/lib/session";
import { db } from "@/lib/db";
import { plainText } from "@/lib/emojis";
import { scopedFilters } from "@/lib/scoped-search";

/** Recherche dans une conversation (membres seulement) : GET ?q=texte, 30 derniers résultats. */
export async function GET(req: Request, ctx: RouteContext<"/api/conversations/[id]/search">) {
  const user = await apiUser();
  if (!user) return NextResponse.json({ error: "Connectez-vous d’abord." }, { status: 401 });
  const { id } = await ctx.params;
  const q = (new URL(req.url).searchParams.get("q") ?? "").trim().slice(0, 100);
  const member = await db.conversationMember.findUnique({ where: { conversationId_userId: { conversationId: id, userId: user.id } }, select: { id: true, historyFrom: true } });
  if (!member) return NextResponse.json({ error: "Conversation introuvable." }, { status: 404 });
  const url = new URL(req.url);
  // Filtre « Personne » du volet : membres de la conversation.
  if (url.searchParams.get("personnes") === "1") {
    const people = await db.conversationMember.findMany({ where: { conversationId: id }, select: { user: { select: { id: true, name: true } } }, orderBy: { user: { name: "asc" } } });
    return NextResponse.json({ people: people.map((p) => p.user) }, { headers: { "Cache-Control": "no-store" } });
  }
  const f = scopedFilters(url, user);
  if (!f.ok) return NextResponse.json({ results: [], more: false });
  void q;
  // Plus de résultats : ?avant=<id du dernier résultat affiché> (du plus récent au plus ancien).
  const avant = new URL(req.url).searchParams.get("avant");
  const cursor = avant ? await db.chatMessage.findFirst({ where: { id: avant, conversationId: id }, select: { createdAt: true } }) : null;
  const rows = await db.chatMessage.findMany({
    where: {
      conversationId: id,
      deletedAt: null,
      kind: "message",
      // Historique partagé à l'ajout : rien avant historyFrom.
      createdAt: {
        ...(cursor ? { lt: cursor.createdAt } : {}),
        ...(member.historyFrom || f.from ? { gte: new Date(Math.max(member.historyFrom?.getTime() ?? 0, f.from?.getTime() ?? 0)) } : {}),
      },
      // Chaque mot, sans accents ni majuscules, dans le texte ou dans le nom d'une pièce jointe ; filtres du volet.
      ...f.where,
    },
    select: { id: true, body: true, createdAt: true, author: { select: { name: true } } },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: 31,
  });
  return NextResponse.json(
    { results: rows.slice(0, 30).map((r) => ({ id: r.id, author: r.author.name, at: r.createdAt.toISOString(), text: plainText(r.body).slice(0, 600), href: `/conversations/${id}?m=${r.id}` })), more: rows.length > 30 },
    { headers: { "Cache-Control": "no-store" } },
  );
}
