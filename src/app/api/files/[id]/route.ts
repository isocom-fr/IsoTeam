import { apiUser } from "@/lib/session";
import { db } from "@/lib/db";
import { canAccessChannel } from "@/lib/channel-access";
import { getStorage } from "@/lib/storage";

export async function GET(req: Request, ctx: RouteContext<"/api/files/[id]">) {
  const { id } = await ctx.params;
  const user = await apiUser();
  if (!user) return new Response("Unauthorized", { status: 401 });
  const userId = user.id;

  let file: { name: string; mimeType: string; storageKey: string } | null = null;
  const teamFile = await db.file.findUnique({ where: { id }, include: { team: true } });
  if (teamFile) {
    const member = await db.membership.findUnique({ where: { userId_teamId: { userId, teamId: teamFile.teamId } } });
    if (!member && teamFile.team.visibility !== "PUBLIC") return new Response("Not found", { status: 404 });
    // Canal privé (lot C6) : membres du canal seulement.
    if (!(await canAccessChannel(teamFile.channelId, userId))) return new Response("Not found", { status: 404 });
    file = teamFile;
  } else {
    // Pièce jointe d'une conversation privée : membres de la conversation seulement.
    const chatFile = await db.chatFile.findFirst({ where: { id, conversation: { members: { some: { userId } } } } });
    if (!chatFile) return new Response("Not found", { status: 404 });
    // Ajouté sans l'historique (audit du 23/12/2026) : pas les fichiers antérieurs à son arrivée.
    const me = await db.conversationMember.findUnique({ where: { conversationId_userId: { conversationId: chatFile.conversationId, userId } }, select: { historyFrom: true } });
    if (me?.historyFrom && chatFile.createdAt < me.historyFrom) return new Response("Not found", { status: 404 });
    file = chatFile;
  }

  // Envoi en flux (audit du 23/12/2026) : le fichier n'est plus chargé en entier dans la mémoire du serveur.
  const data = await getStorage().open(file.storageKey);
  if (!data) return new Response("File content missing", { status: 410 });

  const download = new URL(req.url).searchParams.get("download") === "1";
  // Never render user-uploaded HTML/SVG inline as a document on our origin.
  const risky = /html|xml|svg|javascript/.test(file.mimeType);
  const disposition = download || (risky && !file.mimeType.startsWith("image/svg")) ? "attachment" : "inline";
  return new Response(data.stream, {
    headers: {
      "Content-Type": file.mimeType,
      ...(data.size !== null ? { "Content-Length": String(data.size) } : {}),
      "Content-Disposition": `${disposition}; filename*=UTF-8''${encodeURIComponent(file.name)}`,
      "Content-Security-Policy": "default-src 'none'; img-src 'self' data:; style-src 'unsafe-inline'; sandbox",
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, max-age=300",
    },
  });
}
