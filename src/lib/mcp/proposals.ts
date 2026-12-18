import "server-only";
import type { McpProposal, Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { proposalExpired } from "@/lib/mcp/rules";

/**
 * Lot E3 : propositions de l'agent. L'agent ne publie jamais : il propose, la personne envoie, modifie ou jette.
 * Une proposition est périmée après 24 h, ou dès que la personne a écrit au même endroit depuis sa création.
 */

export const MAX_PENDING = 20;

/** Dernier message de la personne à l'endroit visé par la proposition (conversation, fil ou canal). */
async function lastOwnMessageAt(p: McpProposal): Promise<Date | null> {
  if (p.kind !== "message") return null;
  if (p.conversationId) {
    const m = await db.chatMessage.findFirst({ where: { conversationId: p.conversationId, authorId: p.userId, createdAt: { gt: p.createdAt } }, select: { createdAt: true }, orderBy: { createdAt: "desc" } });
    return m?.createdAt ?? null;
  }
  if (p.channelId) {
    const m = await db.message.findFirst({
      where: { channelId: p.channelId, authorId: p.userId, createdAt: { gt: p.createdAt }, ...(p.parentId ? { OR: [{ parentId: p.parentId }, { id: p.parentId }] } : { parentId: null }) },
      select: { createdAt: true },
      orderBy: { createdAt: "desc" },
    });
    return m?.createdAt ?? null;
  }
  return null;
}

/** Marque périmées les propositions qui le sont devenues ; renvoie celles qui restent en attente. */
export async function freshPending(rows: McpProposal[], now = new Date()) {
  const keep: McpProposal[] = [];
  const stale: string[] = [];
  for (const p of rows) {
    if (proposalExpired(p, await lastOwnMessageAt(p), now)) stale.push(p.id);
    else keep.push(p);
  }
  if (stale.length) await db.mcpProposal.updateMany({ where: { id: { in: stale }, status: "pending" }, data: { status: "expired", decidedAt: now } });
  return keep;
}

export async function pendingProposals(userId: string, where: Prisma.McpProposalWhereInput) {
  const rows = await db.mcpProposal.findMany({ where: { userId, status: "pending", ...where }, orderBy: { createdAt: "asc" }, take: MAX_PENDING });
  return freshPending(rows);
}

export const STATUS_LABELS: Record<string, string> = {
  pending: "en attente",
  sent: "envoyée",
  edited: "modifiée puis envoyée",
  discarded: "jetée",
  expired: "périmée",
};

/** Nombre de propositions en attente (moins de 24 h) par conversation, pour le badge de la liste. */
export async function pendingByConversation(userId: string, conversationIds: string[]) {
  if (!conversationIds.length) return new Map<string, number>();
  const rows = await db.mcpProposal.groupBy({
    by: ["conversationId"],
    where: { userId, status: "pending", conversationId: { in: conversationIds }, createdAt: { gt: new Date(Date.now() - 86400_000) } },
    _count: { _all: true },
  });
  return new Map(rows.map((r) => [r.conversationId ?? "", r._count._all]));
}
