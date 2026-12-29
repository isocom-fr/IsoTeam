import "server-only";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { ACTIVE_CARD, POSITION_GAP, positionAt, requireBoardEdit, requireCard } from "@/lib/tasks";
import { notifyCard, recordAction, subscribe } from "@/lib/task-events";
import type { McpContext } from "@/lib/mcp/core";
import { ToolRefusal } from "@/lib/mcp/server";
import { hiddenCopies, refused } from "@/lib/mcp/scope";
import { safeInternalPath } from "@/lib/utils";

/**
 * Lot E3 bis : opérations de tâches faites par l'agent au nom de la personne, avec ses droits (éditeur du tableau)
 * et le même historique que l'interface (TaskAction), complété de « via [nom du jeton] ».
 * Ce module n'est pas une action serveur : il n'est appelable que depuis /api/mcp, après authentification du jeton.
 * Jamais de suppression, d'archivage, de corbeille, de création de tableau ou de projet, ni de changement de droits.
 */

const refresh = () => revalidatePath("/taches", "layout");
const clean = (v: unknown, max: number) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, max);

/** Carte modifiable par la personne (éditeur), active (ni archivée ni à la corbeille). */
export async function editableCard(ctx: McpContext, cardId: string) {
  const access = await requireCard(cardId, ctx.user, true).catch((e: unknown) => {
    throw new ToolRefusal(e instanceof Error && /lecture/.test(e.message) ? "Accès en lecture seule à ce tableau : modification impossible." : "Carte introuvable ou inaccessible.");
  });
  if ((await hiddenCopies(ctx, [access.card]))(access.card)) throw refused();
  if (access.card.archivedAt || access.card.trashedAt) throw new ToolRefusal("Carte archivée ou à la corbeille : modification impossible.");
  return access;
}

function parseDue(v: string | null | undefined) {
  if (v === undefined) return undefined;
  if (v === null || v === "") return null;
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) throw new ToolRefusal("Date d’échéance invalide (format ISO 8601 attendu, par exemple 2027-01-15T17:00:00+01:00).");
  return d;
}

function validSource(url?: string) {
  if (!url) return null;
  const u = url.trim().slice(0, 500);
  if (u.startsWith("/")) return safeInternalPath(u, "") || null;
  try {
    const p = new URL(u);
    return p.protocol === "https:" || p.protocol === "http:" ? p.toString() : null;
  } catch {
    return null;
  }
}

export async function createCardAsAgent(ctx: McpContext, input: { listId: string; name: string; description?: string; due?: string | null; sourceUrl?: string; sourceLabel?: string }) {
  const list = await db.taskList.findUnique({ where: { id: input.listId } });
  if (!list) throw new ToolRefusal("Liste introuvable.");
  await requireBoardEdit(list.boardId, ctx.user).catch((e: unknown) => {
    throw new ToolRefusal(e instanceof Error && /lecture/.test(e.message) ? "Accès en lecture seule à ce tableau : création impossible." : "Tableau introuvable ou inaccessible.");
  });
  const name = clean(input.name, 500);
  if (!name) throw new ToolRefusal("Donnez un titre à la carte.");
  const due = parseDue(input.due);
  const first = await db.taskCard.findFirst({ where: { listId: list.id, ...ACTIVE_CARD }, orderBy: { position: "asc" } });
  let position = first ? first.position / 2 : POSITION_GAP;
  if (first && position < 1e-6) {
    const all = await db.taskCard.findMany({ where: { listId: list.id }, orderBy: { position: "asc" } });
    await db.$transaction(all.map((c, i) => db.taskCard.update({ where: { id: c.id }, data: { position: (i + 2) * POSITION_GAP } })));
    position = POSITION_GAP;
  }
  const sourceUrl = validSource(input.sourceUrl);
  const card = await db.taskCard.create({
    data: {
      boardId: list.boardId,
      listId: list.id,
      name,
      description: input.description ? String(input.description).slice(0, 20000).trim() || null : null,
      dueDate: due ?? null,
      position,
      creatorId: ctx.user.id,
      sourceUrl,
      sourceLabel: sourceUrl ? clean(input.sourceLabel || "Source", 200) : null,
      // La personne est membre de la carte créée pour elle.
      members: { create: { userId: ctx.user.id } },
    },
  });
  await recordAction(card.id, ctx.user.id, "createCard", { list: list.name, via: ctx.token.name });
  await subscribe(card.id, ctx.user.id);
  refresh();
  return card;
}

export async function updateCardAsAgent(ctx: McpContext, cardId: string, data: { name?: string; description?: string; due?: string | null; done?: boolean; listId?: string }) {
  const { card } = await editableCard(ctx, cardId);
  const via = ctx.token.name;
  const patch: { name?: string; description?: string | null; dueDate?: Date | null; dueCompleted?: boolean; dueRemindedAt?: Date | null; listId?: string; position?: number } = {};
  if (data.name !== undefined) {
    const n = clean(data.name, 500);
    if (!n) throw new ToolRefusal("Le titre ne peut pas être vide.");
    patch.name = n;
  }
  if (data.description !== undefined) patch.description = String(data.description).slice(0, 20000).trim() || null;
  const due = parseDue(data.due);
  if (due !== undefined) {
    patch.dueDate = due;
    if (due === null) patch.dueCompleted = false;
    if (due?.getTime() !== card.dueDate?.getTime()) patch.dueRemindedAt = null;
  }
  if (data.done !== undefined) {
    if (!(patch.dueDate ?? card.dueDate)) throw new ToolRefusal("La carte n’a pas d’échéance : rien à marquer comme terminé.");
    patch.dueCompleted = data.done;
  }
  let toList: { id: string; name: string } | null = null;
  if (data.listId && data.listId !== card.listId) {
    const list = await db.taskList.findUnique({ where: { id: data.listId } });
    if (!list || list.boardId !== card.boardId) throw new ToolRefusal("Une carte ne peut changer que de liste dans le même tableau.");
    const others = await db.taskCard.findMany({ where: { listId: list.id, id: { not: card.id }, ...ACTIVE_CARD }, orderBy: { position: "asc" } });
    patch.listId = list.id;
    patch.position = positionAt(others, others.length) ?? (others.length + 1) * POSITION_GAP;
    toList = list;
  }
  await db.taskCard.update({ where: { id: card.id }, data: patch });
  const changes: string[] = [];
  if (patch.name && patch.name !== card.name) {
    await recordAction(card.id, ctx.user.id, "rename", { from: card.name, to: patch.name, via });
    changes.push("titre");
  }
  if (patch.description !== undefined && patch.description !== card.description) {
    await recordAction(card.id, ctx.user.id, "describe", { via, previous: card.description ?? "" });
    changes.push("description");
  }
  if (patch.dueDate !== undefined && patch.dueDate?.getTime() !== card.dueDate?.getTime()) {
    await recordAction(card.id, ctx.user.id, patch.dueDate ? "setDue" : "removeDue", { ...(patch.dueDate ? { due: patch.dueDate.toISOString() } : {}), ...(card.dueDate ? { previous: card.dueDate.toISOString() } : {}), via });
    changes.push("échéance");
  }
  if (patch.dueCompleted !== undefined && patch.dueCompleted !== card.dueCompleted && (patch.dueDate ?? card.dueDate)) {
    await recordAction(card.id, ctx.user.id, patch.dueCompleted ? "completeDue" : "uncompleteDue", { via });
    changes.push(patch.dueCompleted ? "terminée" : "rouverte");
  }
  if (toList) {
    const from = await db.taskList.findUnique({ where: { id: card.listId } });
    const d = { fromList: from?.name ?? "", toList: toList.name, via };
    const action = await recordAction(card.id, ctx.user.id, "moveCard", d);
    await notifyCard({ cardId: card.id, actorId: ctx.user.id, type: "moveCard", actionId: action.id, data: d });
    changes.push(`déplacée vers « ${toList.name} »`);
  }
  refresh();
  return changes;
}

export async function addChecklistItemAsAgent(ctx: McpContext, cardId: string, text: string, checklistId?: string) {
  const { card } = await editableCard(ctx, cardId);
  const name = clean(text, 1000);
  if (!name) throw new ToolRefusal("Écrivez l’élément à ajouter.");
  let cl = checklistId ? await db.taskChecklist.findFirst({ where: { id: checklistId, cardId: card.id } }) : await db.taskChecklist.findFirst({ where: { cardId: card.id }, orderBy: { position: "asc" } });
  if (checklistId && !cl) throw new ToolRefusal("Checklist introuvable sur cette carte.");
  if (!cl) cl = await db.taskChecklist.create({ data: { cardId: card.id, name: "Checklist", position: POSITION_GAP } });
  const last = await db.taskChecklistItem.findFirst({ where: { checklistId: cl.id }, orderBy: { position: "desc" } });
  const item = await db.taskChecklistItem.create({ data: { checklistId: cl.id, name, position: (last?.position ?? 0) + POSITION_GAP } });
  await recordAction(card.id, ctx.user.id, "addItem", { item: name, checklist: cl.name, via: ctx.token.name });
  refresh();
  return item;
}

export async function toggleChecklistItemAsAgent(ctx: McpContext, itemId: string, done: boolean) {
  const item = await db.taskChecklistItem.findUnique({ where: { id: itemId }, include: { checklist: { select: { cardId: true } } } });
  if (!item) throw new ToolRefusal("Élément introuvable.");
  const { card } = await editableCard(ctx, item.checklist.cardId);
  if (item.done !== done) {
    await db.taskChecklistItem.update({ where: { id: item.id }, data: { done } });
    await recordAction(card.id, ctx.user.id, done ? "completeItem" : "uncompleteItem", { item: item.name, via: ctx.token.name });
  }
  refresh();
  return { card, item };
}

/** Personnes qui ont accès au tableau de la carte (affectables). */
export async function assignableIds(cardId: string) {
  const card = await db.taskCard.findUnique({ where: { id: cardId }, select: { board: { select: { members: { select: { userId: true } }, project: { select: { ownerId: true, managers: { select: { userId: true } } } } } } } });
  if (!card) return new Set<string>();
  const ids = [...card.board.members.map((m) => m.userId), ...card.board.project.managers.map((m) => m.userId), ...(card.board.project.ownerId ? [card.board.project.ownerId] : [])];
  return new Set(ids);
}
