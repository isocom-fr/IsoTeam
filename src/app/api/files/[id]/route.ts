import { apiUser } from "@/lib/session";
import { db } from "@/lib/db";
import { canAccessChannel } from "@/lib/channel-access";
import { serveFile } from "@/lib/file-response";

export async function GET(req: Request, ctx: RouteContext<"/api/files/[id]">) {
  const { id } = await ctx.params;
  const user = await apiUser();
  if (!user) return new Response("Unauthorized", { status: 401 });
  const userId = user.id;

  const teamFile = await db.file.findUnique({ where: { id }, include: { team: true, message: { select: { deletedAt: true } } } });
  if (teamFile) {
    const member = await db.membership.findUnique({ where: { userId_teamId: { userId, teamId: teamFile.teamId } } });
    if (!member && teamFile.team.visibility !== "PUBLIC") return new Response("Not found", { status: 404 });
    // Canal privé (lot C6) : membres du canal seulement.
    if (!(await canAccessChannel(teamFile.channelId, userId))) return new Response("Not found", { status: 404 });
    // Message supprimé (audit du 28/12/2026) : ses pièces jointes ne sont plus servies, même pendant le délai d'annulation.
    if (teamFile.message?.deletedAt) return new Response("Not found", { status: 404 });
    return serveFile(req, teamFile);
  }
  // Pièce jointe d'une conversation privée : membres de la conversation seulement.
  const chatFile = await db.chatFile.findFirst({ where: { id, conversation: { members: { some: { userId } } } }, include: { message: { select: { deletedAt: true } } } });
  if (!chatFile || chatFile.message?.deletedAt) return new Response("Not found", { status: 404 });
  // Ajouté sans l'historique (audit du 23/12/2026) : pas les fichiers antérieurs à son arrivée.
  const me = await db.conversationMember.findUnique({ where: { conversationId_userId: { conversationId: chatFile.conversationId, userId } }, select: { historyFrom: true } });
  if (me?.historyFrom && chatFile.createdAt < me.historyFrom) return new Response("Not found", { status: 404 });
  return serveFile(req, chatFile);
}
