import "server-only";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { channelVisibleWhere } from "@/lib/channel-access-rules";
import type { McpContext } from "@/lib/mcp/core";
import { asVisibility, channelInScope, conversationInScope } from "@/lib/mcp/rules";
import { ToolRefusal } from "@/lib/mcp/server";

/**
 * Lot E2 : portée de lecture d'un agent = droits IsoTeams de la personne (équipes, canaux privés, historique partagé)
 * ∩ exclusions de l'administrateur ∩ choix de la personne (toutes, sélection, aucune).
 */

const NOWHERE = { id: { in: [] as string[] } };

/** Canaux lisibles : équipe dont la personne est membre ou équipe publique, canal privé seulement si membre. */
export function readableChannelWhere(ctx: McpContext): Prisma.ChannelWhereInput {
  const { user, settings, access } = ctx;
  const v = asVisibility(access.visibility);
  return {
    AND: [
      { team: { OR: [{ memberships: { some: { userId: user.id } } }, { visibility: "PUBLIC" }] } },
      channelVisibleWhere(user.id),
      { id: { notIn: settings.excludedChannelIds } },
      { teamId: { notIn: settings.excludedTeamIds } },
      v === "all" ? {} : v === "selection" ? { id: { in: access.selectedChannelIds } } : NOWHERE,
    ],
  };
}

export function readableConversationWhere(ctx: McpContext): Prisma.ConversationWhereInput {
  const v = asVisibility(ctx.access.visibility);
  return {
    members: { some: { userId: ctx.user.id } },
    ...(v === "all" ? {} : v === "selection" ? { id: { in: ctx.access.selectedConversationIds } } : NOWHERE),
  };
}

/** Messages de conversation lisibles, historique partagé respecté (rien avant la date d'arrivée). */
export async function readableChatMessageWhere(ctx: McpContext, conversationId?: string): Promise<Prisma.ChatMessageWhereInput> {
  const members = await db.conversationMember.findMany({
    where: { userId: ctx.user.id, ...(conversationId ? { conversationId } : {}), conversation: readableConversationWhere(ctx) },
    select: { conversationId: true, historyFrom: true },
  });
  if (members.length === 0) return { id: { in: [] } };
  const full = members.filter((m) => !m.historyFrom).map((m) => m.conversationId);
  const limited = members.filter((m) => m.historyFrom);
  return {
    deletedAt: null,
    OR: [...(full.length ? [{ conversationId: { in: full } }] : []), ...limited.map((m) => ({ conversationId: m.conversationId, createdAt: { gte: m.historyFrom! } }))],
  };
}

/** Messages de canal lisibles (publications et réponses), hors publications supprimées. */
export function readableChannelMessageWhere(ctx: McpContext): Prisma.MessageWhereInput {
  return { channel: readableChannelWhere(ctx), deletedAt: null, kind: { not: "deleted" }, NOT: { parent: { is: { deletedAt: { not: null } } } } };
}

/** Conversation d'où vient une carte créée depuis un message (« /conversations/<id>?m=… »). */
const conversationOf = (url: string | null) => (url ? /\/conversations\/([a-z0-9]{6,40})/.exec(url)?.[1] : null) ?? null;

type Sourced = { sourceChannelId: string | null; sourceUrl?: string | null };

/**
 * Copies d'un message hors de portée (audit du 28/12/2026) : une carte créée depuis un message, ou un transfert, garde la
 * trace de son canal d'origine. Si ce canal est exclu ou non choisi, la copie n'est pas transmise non plus.
 */
export async function hiddenCopies<T extends Sourced>(ctx: McpContext, rows: T[]): Promise<(row: T) => boolean> {
  const ids = [...new Set(rows.map((r) => r.sourceChannelId).filter((x): x is string => !!x))];
  const channels = ids.length ? await db.channel.findMany({ where: { id: { in: ids } }, select: { id: true, teamId: true } }) : [];
  const known = new Map(channels.map((c) => [c.id, c]));
  return (r) => {
    if (r.sourceChannelId) {
      if (ctx.settings.excludedChannelIds.includes(r.sourceChannelId)) return true;
      const c = known.get(r.sourceChannelId);
      if (c && !channelInScope(c, ctx.settings, ctx.access)) return true;
    }
    const conv = conversationOf(r.sourceUrl ?? null);
    return !!conv && !conversationInScope(conv, ctx.access);
  };
}

const REFUSED = "Introuvable, inaccessible ou exclu des agents IA.";

/** Canal lisible, sinon refus identique qu'il n'existe pas, soit privé ou exclu (on ne révèle rien). */
export async function requireReadableChannel(ctx: McpContext, channelId: string) {
  const channel = await db.channel.findFirst({ where: { id: channelId, ...readableChannelWhere(ctx) }, include: { team: { select: { id: true, name: true, slug: true } } } });
  if (!channel || !channelInScope(channel, ctx.settings, ctx.access)) throw new ToolRefusal(REFUSED);
  return channel;
}

export async function requireReadableConversation(ctx: McpContext, conversationId: string) {
  const member = await db.conversationMember.findUnique({
    where: { conversationId_userId: { conversationId, userId: ctx.user.id } },
    include: { conversation: { include: { members: { include: { user: { select: { id: true, name: true } } } } } } },
  });
  if (!member || !conversationInScope(conversationId, ctx.access)) throw new ToolRefusal(REFUSED);
  return { conversation: member.conversation, historyFrom: member.historyFrom };
}

export const refused = () => new ToolRefusal(REFUSED);
