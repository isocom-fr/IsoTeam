"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { textToHtml } from "@/lib/rich";
import { postMessage, sendChatMessage, toggleChatReaction, toggleReaction } from "@/lib/actions";
import { toggleCardMember } from "@/lib/task-actions";
import { addComment } from "@/lib/task-card-actions";
import { freshPending } from "@/lib/mcp/proposals";
import { activeAccess, getMcpSettings } from "@/lib/mcp/core";
import { splitPost } from "@/lib/mcp/split-post";
import { UserError } from "@/lib/user-error";

/**
 * Lot E3 : décisions de la personne sur une proposition. L'envoi passe par les mêmes fonctions que l'interface
 * (droits, canal modéré, conversation avec un compte désactivé, notifications et mentions) : c'est la personne qui publie.
 */

async function claim(id: string, status: "sent" | "edited" | "discarded") {
  const user = await requireUser();
  const p = await db.mcpProposal.findFirst({ where: { id, userId: user.id } });
  if (!p || p.status !== "pending") throw new UserError("Cette proposition n’est plus disponible.");
  // Agents coupés ou accès retiré : plus rien ne part, même proposé avant. Jeter reste possible.
  if (status !== "discarded" && (!(await getMcpSettings()).enabled || !(await activeAccess(user.id)))) throw new UserError("Les agents IA sont coupés : cette proposition ne peut plus être envoyée.");
  if (!(await freshPending([p])).length) throw new UserError("Cette proposition est périmée.");
  // Une seule décision, même en cas de double clic.
  const r = await db.mcpProposal.updateMany({ where: { id, status: "pending" }, data: { status, decidedAt: new Date() } });
  if (r.count !== 1) throw new UserError("Cette proposition n’est plus disponible.");
  return { user, p };
}

const undo = (id: string) => db.mcpProposal.update({ where: { id }, data: { status: "pending", decidedAt: null } });
const refresh = () => {
  revalidatePath("/conversations", "layout");
  revalidatePath("/t", "layout");
  revalidatePath("/taches", "layout");
  revalidatePath("/activite");
};

export async function discardProposal(id: string) {
  await claim(id, "discarded");
  refresh();
}

/** Envoie la proposition telle quelle, ou modifiée (`text`), au nom de la personne connectée. */
export async function sendProposal(id: string, text?: string) {
  const edited = typeof text === "string";
  const { user, p } = await claim(id, edited ? "edited" : "sent");
  try {
    if (p.kind === "message") {
      const body = (edited ? text : p.content ?? "").trim().slice(0, 8000);
      if (!body) throw new UserError("Le message est vide.");
      if (edited) await db.mcpProposal.update({ where: { id }, data: { content: body } });
      const post = p.channelId && !p.parentId ? splitPost(body) : null;
      const html = textToHtml(post ? post.text : body);
      if (p.conversationId) {
        const res = await sendChatMessage(p.conversationId, html);
        if (res?.error) throw new UserError(res.error);
      } else if (p.channelId) {
        const fd = new FormData();
        fd.set("html", html);
        if (p.parentId) fd.set("parentId", p.parentId);
        // Nouvelle publication : objet obligatoire ; la première ligne sert d'objet et n'est pas répétée dans le texte.
        else fd.set("subject", post!.subject);
        const res = await postMessage(p.channelId, undefined, fd);
        if (res?.error) throw new UserError(res.error);
      } else throw new UserError("Destination inconnue.");
    } else if (p.kind === "reaction" && p.messageId && p.content) {
      // Une réaction déjà posée n'est pas retirée (l'action d'IsoTeams bascule).
      if (p.conversationId) {
        const has = await db.chatReaction.findUnique({ where: { messageId_userId_emoji: { messageId: p.messageId, userId: user.id, emoji: p.content } } });
        if (!has) await toggleChatReaction(p.messageId, p.content);
      } else {
        const has = await db.reaction.findUnique({ where: { messageId_userId_emoji: { messageId: p.messageId, userId: user.id, emoji: p.content } } });
        if (!has) await toggleReaction(p.messageId, p.content);
      }
    } else if (p.kind === "card_members" && p.cardId) {
      // Validée par la personne : mêmes contrôles et même historique que l'interface (droit d'édition du tableau).
      const ids = ((p.data as { userIds?: unknown } | null)?.userIds ?? []) as unknown[];
      for (const uid of ids) if (typeof uid === "string") await toggleCardMember(p.cardId, uid, true);
    } else if (p.kind === "comment" && p.cardId) {
      const body = (edited ? text : p.content ?? "").trim().slice(0, 10000);
      if (!body) throw new UserError("Le commentaire est vide.");
      if (edited) await db.mcpProposal.update({ where: { id }, data: { content: body } });
      await addComment(p.cardId, body);
    } else throw new UserError("Proposition inconnue.");
  } catch (e) {
    await undo(id);
    throw e;
  }
  refresh();
}
