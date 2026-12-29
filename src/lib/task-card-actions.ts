"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { assertChannelAccess } from "@/lib/channel-access";
import { requireUser } from "@/lib/session";
import { POSITION_GAP, ensurePersonalProject, positionAt, requireLiveCard } from "@/lib/tasks";
import { requireChatMessageAccess } from "@/lib/chat";
import { notifyCard, notifyComment, recordAction, subscribe } from "@/lib/task-events";
import { getStorage } from "@/lib/storage";
import { plainText } from "@/lib/emojis";
import { UserError } from "@/lib/user-error";

const refresh = () => revalidatePath("/taches", "layout");
const clean = (v: unknown, max = 200) => String(v ?? "").trim().slice(0, max);

/* ---------- Abonnement ---------- */

export async function setCardSubscription(cardId: string, on: boolean) {
  const user = await requireUser();
  const { card } = await requireLiveCard(cardId, user, false);
  if (on) await subscribe(card.id, user.id);
  else await db.taskCardSubscription.deleteMany({ where: { cardId: card.id, userId: user.id } });
  refresh();
}

/* ---------- Checklists ---------- */

async function checklistForEdit(checklistId: string) {
  const user = await requireUser();
  const cl = await db.taskChecklist.findUnique({ where: { id: checklistId } });
  if (!cl) throw new UserError("Cette checklist n’existe plus.");
  const access = await requireLiveCard(cl.cardId, user, true);
  return { user, cl, ...access };
}

async function itemForEdit(itemId: string) {
  const item = await db.taskChecklistItem.findUnique({ where: { id: itemId } });
  if (!item) throw new UserError("Cet élément n’existe plus.");
  return { item, ...(await checklistForEdit(item.checklistId)) };
}

export async function createChecklist(cardId: string, name: string) {
  const user = await requireUser();
  const { card } = await requireLiveCard(cardId, user, true);
  const n = clean(name, 200) || "Checklist";
  const last = await db.taskChecklist.findFirst({ where: { cardId: card.id }, orderBy: { position: "desc" } });
  const cl = await db.taskChecklist.create({ data: { cardId: card.id, name: n, position: (last?.position ?? 0) + POSITION_GAP } });
  refresh();
  return cl.id;
}

export async function updateChecklist(checklistId: string, data: { name?: string; hideCompleted?: boolean }) {
  const { cl } = await checklistForEdit(checklistId);
  const patch: { name?: string; hideCompleted?: boolean } = {};
  if (data.name !== undefined) {
    const n = clean(data.name, 200);
    if (!n) throw new UserError("Donnez un nom à la checklist.");
    patch.name = n;
  }
  if (data.hideCompleted !== undefined) patch.hideCompleted = Boolean(data.hideCompleted);
  await db.taskChecklist.update({ where: { id: cl.id }, data: patch });
  refresh();
}

export async function deleteChecklist(checklistId: string) {
  const { cl } = await checklistForEdit(checklistId);
  await db.taskChecklist.delete({ where: { id: cl.id } });
  refresh();
}

export async function addChecklistItem(checklistId: string, name: string) {
  const { cl } = await checklistForEdit(checklistId);
  const n = clean(name, 1000);
  if (!n) throw new UserError("Écrivez l’élément à ajouter.");
  const last = await db.taskChecklistItem.findFirst({ where: { checklistId: cl.id }, orderBy: { position: "desc" } });
  await db.taskChecklistItem.create({ data: { checklistId: cl.id, name: n, position: (last?.position ?? 0) + POSITION_GAP } });
  refresh();
}

export async function updateChecklistItem(itemId: string, data: { name?: string; done?: boolean; assigneeId?: string | null }) {
  const { item, user, card, board, project } = await itemForEdit(itemId);
  const patch: { name?: string; done?: boolean; assigneeId?: string | null } = {};
  if (data.name !== undefined) {
    const n = clean(data.name, 1000);
    if (!n) throw new UserError("L’élément ne peut pas être vide.");
    patch.name = n;
  }
  if (data.done !== undefined) patch.done = Boolean(data.done);
  if (data.assigneeId !== undefined) {
    if (data.assigneeId) {
      const ok = project.ownerId === data.assigneeId || project.managers.some((m) => m.userId === data.assigneeId) || board.members.some((m) => m.userId === data.assigneeId);
      if (!ok) throw new UserError("Cette personne n’a pas accès au tableau.");
      if (!(await db.user.count({ where: { id: data.assigneeId, active: true } }))) throw new UserError("Ce compte est désactivé.");
    }
    patch.assigneeId = data.assigneeId || null;
  }
  await db.taskChecklistItem.update({ where: { id: item.id }, data: patch });
  if (patch.assigneeId && patch.assigneeId !== item.assigneeId) await notifyCard({ cardId: card.id, actorId: user.id, type: "assignItem", to: [patch.assigneeId], data: { item: patch.name ?? item.name } });
  if (patch.done !== undefined && patch.done !== item.done) await recordAction(card.id, user.id, patch.done ? "completeItem" : "uncompleteItem", { item: item.name });
  refresh();
}

export async function deleteChecklistItem(itemId: string) {
  const { item } = await itemForEdit(itemId);
  await db.taskChecklistItem.delete({ where: { id: item.id } });
  refresh();
}

/** Déplace un élément à l'index donné, dans sa checklist ou dans une autre checklist de la même carte. */
export async function moveChecklistItem(itemId: string, toChecklistId: string, index: number) {
  const { item, card } = await itemForEdit(itemId);
  const target = await db.taskChecklist.findUnique({ where: { id: toChecklistId } });
  if (!target || target.cardId !== card.id) throw new UserError("Checklist introuvable.");
  const others = await db.taskChecklistItem.findMany({ where: { checklistId: target.id, id: { not: item.id } }, orderBy: { position: "asc" } });
  let pos = positionAt(others, index);
  if (pos === null) {
    await db.$transaction(others.map((o, i) => db.taskChecklistItem.update({ where: { id: o.id }, data: { position: (i + 1) * POSITION_GAP } })));
    pos = positionAt(others.map((_, i) => ({ position: (i + 1) * POSITION_GAP })), index)!;
  }
  await db.taskChecklistItem.update({ where: { id: item.id }, data: { checklistId: target.id, position: pos } });
  refresh();
}

/* ---------- Commentaires ---------- */

/** Les lecteurs d'un tableau peuvent aussi commenter. */
export async function addComment(cardId: string, text: string) {
  const user = await requireUser();
  const { card } = await requireLiveCard(cardId, user, false);
  const t = String(text ?? "").trim().slice(0, 10000);
  if (!t) throw new UserError("Écrivez un commentaire.");
  const comment = await db.taskComment.create({ data: { cardId: card.id, userId: user.id, text: t } });
  await subscribe(card.id, user.id);
  await notifyComment(card.id, card.boardId, user.id, comment.id, t);
  refresh();
  revalidatePath("/activite");
}

async function commentForChange(commentId: string) {
  const user = await requireUser();
  const c = await db.taskComment.findUnique({ where: { id: commentId } });
  if (!c) throw new UserError("Ce commentaire n’existe plus.");
  const access = await requireLiveCard(c.cardId, user, false);
  return { user, c, ...access };
}

export async function editComment(commentId: string, text: string) {
  const { user, c } = await commentForChange(commentId);
  if (c.userId !== user.id) throw new UserError("Vous ne pouvez modifier que vos commentaires.");
  const t = String(text ?? "").trim().slice(0, 10000);
  if (!t) throw new UserError("Le commentaire ne peut pas être vide.");
  await db.taskComment.update({ where: { id: c.id }, data: { text: t, editedAt: new Date() } });
  refresh();
}

export async function deleteComment(commentId: string) {
  const { user, c, manager } = await commentForChange(commentId);
  if (c.userId !== user.id && !manager) throw new UserError("Seuls l’auteur et les gestionnaires du projet peuvent supprimer ce commentaire.");
  await db.taskComment.delete({ where: { id: c.id } });
  refresh();
}

/* ---------- Pièces jointes ---------- */

export async function addLinkAttachment(cardId: string, url: string, name: string) {
  const user = await requireUser();
  const { card } = await requireLiveCard(cardId, user, true);
  const u = clean(url, 2000);
  if (!/^https?:\/\/\S+$/i.test(u)) throw new UserError("Adresse invalide : elle doit commencer par https://.");
  const n = clean(name, 200) || u.replace(/^https?:\/\//i, "").slice(0, 200);
  await db.taskAttachment.create({ data: { cardId: card.id, creatorId: user.id, name: n, url: u } });
  await recordAction(card.id, user.id, "addAttachment", { name: n });
  refresh();
}

async function attachmentForEdit(attachmentId: string) {
  const user = await requireUser();
  const a = await db.taskAttachment.findUnique({ where: { id: attachmentId } });
  if (!a) throw new UserError("Cette pièce jointe n’existe plus.");
  const access = await requireLiveCard(a.cardId, user, true);
  return { user, a, ...access };
}

export async function renameAttachment(attachmentId: string, name: string) {
  const { a } = await attachmentForEdit(attachmentId);
  const n = clean(name, 200);
  if (!n) throw new UserError("Donnez un nom à la pièce jointe.");
  await db.taskAttachment.update({ where: { id: a.id }, data: { name: n } });
  refresh();
}

export async function deleteAttachment(attachmentId: string) {
  const { a } = await attachmentForEdit(attachmentId);
  await db.taskAttachment.delete({ where: { id: a.id } });
  if (a.storageKey) await getStorage().delete(a.storageKey).catch((e) => console.error("[tâches] suppression du fichier", e));
  refresh();
}

export async function setCardCover(cardId: string, attachmentId: string | null) {
  const user = await requireUser();
  const { card } = await requireLiveCard(cardId, user, true);
  if (attachmentId) {
    const a = await db.taskAttachment.findUnique({ where: { id: attachmentId } });
    if (!a || a.cardId !== card.id || !a.mimeType?.startsWith("image/")) throw new UserError("Seule une image de la carte peut servir de couverture.");
  }
  await db.taskCard.update({ where: { id: card.id }, data: { coverAttachmentId: attachmentId } });
  refresh();
}

/* ---------- Créer une tâche depuis un message ---------- */

/** Carte dans « Mes tâches », première liste (« À faire »), avec un lien vers le message d'origine. */
export async function createTaskFromMessage(kind: "message" | "chat", id: string) {
  const user = await requireUser();
  let title: string, text: string, href: string, label: string, sourceChannelId: string | null;
  if (kind === "message") {
    const msg = await db.message.findFirst({ where: { id, deletedAt: null }, include: { author: true, channel: { include: { team: true } } } });
    if (!msg) throw new UserError("Ce message n’existe plus.");
    const member = await db.membership.findUnique({ where: { userId_teamId: { userId: user.id, teamId: msg.channel.teamId } } });
    if (!member && msg.channel.team.visibility === "PRIVATE") throw new UserError("Ce message n’existe plus.");
    await assertChannelAccess(msg.channelId, user.id); // canal privé (lot C6)
    text = plainText(msg.body);
    title = msg.subject || text;
    href = `/t/${msg.channel.team.slug}/${msg.channel.slug}/fil/${msg.parentId ?? msg.id}`;
    label = `Message de ${msg.author.name} dans ${msg.channel.team.name} › ${msg.channel.name}`;
    sourceChannelId = msg.sourceChannelId ?? msg.channelId;
  } else {
    const msg = await db.chatMessage.findFirst({ where: { id, deletedAt: null, conversation: { members: { some: { userId: user.id } } } }, include: { author: true } });
    if (!msg) throw new UserError("Ce message n’existe plus.");
    await requireChatMessageAccess(msg, user.id); // historique non partagé (audit du 28/12/2026)
    text = plainText(msg.body);
    title = text;
    sourceChannelId = msg.sourceChannelId;
    href = `/conversations/${msg.conversationId}`;
    label = `Message de ${msg.author.name} dans une conversation`;
  }
  const name = (title.replace(/\s+/g, " ").trim() || "Tâche issue d’un message").slice(0, 120);
  const project = await ensurePersonalProject(user);
  const boardId = project.boards[0].id;
  const list = await db.taskList.findFirst({ where: { boardId }, orderBy: { position: "asc" } });
  if (!list) throw new UserError("Votre tableau « Mes tâches » n’a plus de liste : créez-en une.");
  const first = await db.taskCard.findFirst({ where: { listId: list.id, archivedAt: null, trashedAt: null }, orderBy: { position: "asc" } });
  const card = await db.taskCard.create({
    data: {
      boardId,
      listId: list.id,
      name,
      description: text.length > name.length ? text.slice(0, 20000) : null,
      position: first ? first.position / 2 : POSITION_GAP,
      creatorId: user.id,
      sourceChannelId,
      sourceUrl: href,
      sourceLabel: label,
    },
  });
  await recordAction(card.id, user.id, "createCard", { list: list.name, fromMessage: true });
  await subscribe(card.id, user.id);
  refresh();
  return { href: `/taches/b/${boardId}?carte=${card.id}` };
}
