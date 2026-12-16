import { NextResponse } from "next/server";
import { apiUser } from "@/lib/session";
import { db } from "@/lib/db";
import { plainText } from "@/lib/emojis";
import { searchWords } from "@/lib/search-norm";

/**
 * Recherche dans un canal (lot C4) : GET ?q=texte, publications et réponses, sans accents ni majuscules (lot A),
 * 30 résultats par page (?avant=<id> pour la suite). Membres de l'équipe, ou tous pour une équipe publique.
 */
export async function GET(req: Request, ctx: RouteContext<"/api/channels/[id]/search">) {
  const user = await apiUser();
  if (!user) return NextResponse.json({ error: "Connectez-vous d’abord." }, { status: 401 });
  const { id } = await ctx.params;
  const url = new URL(req.url);
  const q = (url.searchParams.get("q") ?? "").trim().slice(0, 100);
  const channel = await db.channel.findUnique({ where: { id }, select: { id: true, slug: true, team: { select: { id: true, slug: true, visibility: true } } } });
  if (!channel) return NextResponse.json({ error: "Canal introuvable." }, { status: 404 });
  const member = await db.membership.findUnique({ where: { userId_teamId: { userId: user.id, teamId: channel.team.id } }, select: { id: true } });
  if (!member && channel.team.visibility !== "PUBLIC") return NextResponse.json({ error: "Canal introuvable." }, { status: 404 });
  const words = searchWords(q);
  if (q.length < 2 || words.length === 0) return NextResponse.json({ results: [], more: false });
  const avant = url.searchParams.get("avant");
  const cursor = avant ? await db.message.findFirst({ where: { id: avant, channelId: id }, select: { createdAt: true } }) : null;
  const rows = await db.message.findMany({
    where: {
      channelId: id,
      deletedAt: null,
      NOT: { parent: { is: { deletedAt: { not: null } } } },
      ...(cursor ? { createdAt: { lt: cursor.createdAt } } : {}),
      AND: words.map((w) => ({ OR: [{ searchText: { contains: w } }, { files: { some: { searchText: { contains: w } } } }] })),
    },
    select: { id: true, parentId: true, subject: true, headline: true, body: true, createdAt: true, author: { select: { name: true } } },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: 31,
  });
  const base = `/t/${channel.team.slug}/${channel.slug}`;
  return NextResponse.json(
    {
      results: rows.slice(0, 30).map((r) => ({
        id: r.id,
        author: r.author.name,
        at: r.createdAt.toISOString(),
        text: [r.headline ?? r.subject, plainText(r.body)].filter(Boolean).join(" · ").slice(0, 200),
        href: `${base}/fil/${r.parentId ?? r.id}#msg-${r.id}`,
      })),
      more: rows.length > 30,
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
