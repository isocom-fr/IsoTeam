import "server-only";
import { z } from "zod";
import { db } from "@/lib/db";
import { isKnownEmoji } from "@/lib/emoji";
import { canWrite, policyError } from "@/lib/channel-policy";
import { assertConversationWritable } from "@/lib/chat";
import { MAX_PENDING, STATUS_LABELS, freshPending } from "@/lib/mcp/proposals";
import { paris } from "@/lib/mcp/format";
import type { McpContext } from "@/lib/mcp/core";
import type { ToolFn } from "@/lib/mcp/server";
import { ToolRefusal } from "@/lib/mcp/server";
import { readableChatMessageWhere, refused, requireReadableChannel, requireReadableConversation } from "@/lib/mcp/scope";

/** Lot E3 : l'agent propose (message, réaction) ; la personne envoie, modifie ou jette dans IsoTeams. */

const id = z.string().min(1).max(64);

async function assertRoom(ctx: McpContext) {
  const n = await db.mcpProposal.count({ where: { userId: ctx.user.id, status: "pending", createdAt: { gt: new Date(Date.now() - 86400_000) } } });
  if (n >= MAX_PENDING) throw new ToolRefusal(`${MAX_PENDING} propositions en attente au plus : attendez que la personne les traite.`);
}

/** La personne pourrait-elle écrire dans ce canal (membre de l'équipe, canal modéré) ? */
async function assertCanPost(ctx: McpContext, channel: { id: string; teamId: string; postPolicy: string; replyPolicy: string }, isReply: boolean) {
  const m = await db.membership.findUnique({ where: { userId_teamId: { userId: ctx.user.id, teamId: channel.teamId } }, select: { role: true } });
  if (!m) throw new ToolRefusal("La personne n’est pas membre de cette équipe : elle ne peut pas y écrire.");
  if (!canWrite(channel, m.role, isReply)) throw new ToolRefusal(policyError(isReply));
}

const done = (pid: string) => ({ text: `Proposition ${pid} créée. Elle s’affiche dans IsoTeams : la personne l’enverra, la modifiera ou la jettera. Rien n’est publié sans elle. Suivi : proposal_status.` });

export function registerProposeTools(tool: ToolFn) {
  tool(
    "propose_message",
    "Propose un message à la personne : dans une conversation, comme nouvelle publication d'un canal, ou en réponse à un fil (thread_id). Pour une nouvelle publication de canal, la première ligne du texte sert d'objet (obligatoire). Texte brut ; « @Prénom Nom » mentionne quelqu'un. Rien n'est publié : la personne valide dans IsoTeams.",
    { conversation_id: id.optional(), channel_id: id.optional(), thread_id: id.optional().describe("Publication du canal à laquelle répondre"), text: z.string().min(1).max(4000) },
    async ({ conversation_id, channel_id, thread_id, text }, ctx) => {
      if (!!conversation_id === !!channel_id) throw new ToolRefusal("Indiquez soit conversation_id, soit channel_id.");
      if (thread_id && !channel_id) throw new ToolRefusal("thread_id va avec channel_id.");
      await assertRoom(ctx);
      const content = text.trim();
      if (!content) throw new ToolRefusal("Message vide.");
      if (conversation_id) {
        await requireReadableConversation(ctx, conversation_id);
        await assertConversationWritable(conversation_id);
        const p = await db.mcpProposal.create({ data: { userId: ctx.user.id, tokenId: ctx.token.id, tokenName: ctx.token.name, kind: "message", conversationId: conversation_id, content } });
        return { ...done(p.id), target: { type: "conversation", id: conversation_id } };
      }
      const channel = await requireReadableChannel(ctx, channel_id!);
      if (thread_id) {
        const root = await db.message.findFirst({ where: { id: thread_id, channelId: channel.id, parentId: null, deletedAt: null }, select: { id: true } });
        if (!root) throw refused();
      }
      await assertCanPost(ctx, channel, !!thread_id);
      const p = await db.mcpProposal.create({ data: { userId: ctx.user.id, tokenId: ctx.token.id, tokenName: ctx.token.name, kind: "message", channelId: channel.id, parentId: thread_id ?? null, content } });
      return { ...done(p.id), target: { type: "channel", id: channel.id } };
    },
    { title: "Proposer un message", readOnly: false },
  );

  tool(
    "propose_reaction",
    "Propose une réaction (émoji, par exemple 👍) à un message de conversation ou de canal. La personne valide dans IsoTeams.",
    { message_id: id, emoji: z.string().min(1).max(16) },
    async ({ message_id, emoji }, ctx) => {
      if (!isKnownEmoji(emoji)) throw new ToolRefusal("Émoji inconnu.");
      await assertRoom(ctx);
      const chat = await db.chatMessage.findFirst({ where: { AND: [{ id: message_id }, await readableChatMessageWhere(ctx)] }, select: { id: true, conversationId: true } });
      if (chat) {
        const p = await db.mcpProposal.create({ data: { userId: ctx.user.id, tokenId: ctx.token.id, tokenName: ctx.token.name, kind: "reaction", conversationId: chat.conversationId, messageId: chat.id, content: emoji } });
        return { ...done(p.id), target: { type: "conversation", id: chat.conversationId } };
      }
      const post = await db.message.findFirst({ where: { id: message_id, deletedAt: null }, select: { id: true, channelId: true, parentId: true } });
      if (!post) throw refused();
      const channel = await requireReadableChannel(ctx, post.channelId);
      if (!(await db.membership.findUnique({ where: { userId_teamId: { userId: ctx.user.id, teamId: channel.teamId } } }))) throw new ToolRefusal("La personne n’est pas membre de cette équipe.");
      const p = await db.mcpProposal.create({
        data: { userId: ctx.user.id, tokenId: ctx.token.id, tokenName: ctx.token.name, kind: "reaction", channelId: channel.id, parentId: post.parentId ?? post.id, messageId: post.id, content: emoji },
      });
      return { ...done(p.id), target: { type: "channel", id: channel.id } };
    },
    { title: "Proposer une réaction", readOnly: false },
  );

  tool("proposal_status", "État de mes propositions (en attente, envoyée, modifiée, jetée, périmée) : une précise ou les 20 dernières.", { proposal_id: id.optional() }, async ({ proposal_id }, ctx) => {
    const pending = await db.mcpProposal.findMany({ where: { userId: ctx.user.id, status: "pending" } });
    await freshPending(pending);
    const rows = await db.mcpProposal.findMany({ where: { userId: ctx.user.id, ...(proposal_id ? { id: proposal_id } : {}) }, orderBy: { createdAt: "desc" }, take: 20 });
    if (!rows.length) return { text: proposal_id ? "Proposition introuvable." : "Aucune proposition." };
    const what: Record<string, string> = { message: "message", reaction: "réaction", card_members: "membres de carte", comment: "commentaire de carte" };
    return {
      text: rows
        .map((p) => `[${p.id}] ${what[p.kind] ?? p.kind} · ${STATUS_LABELS[p.status] ?? p.status} · proposée ${paris(p.createdAt)}${p.decidedAt ? ` · décidée ${paris(p.decidedAt)}` : ""}${p.tokenName !== ctx.token.name ? ` · via ${p.tokenName}` : ""}`)
        .join("\n"),
    };
  }, { title: "État des propositions" });
}
