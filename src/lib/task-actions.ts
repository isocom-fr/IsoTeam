"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/session";
import {
  ACTIVE_CARD,
  DEFAULT_LISTS,
  POSITION_GAP,
  attachmentKeys,
  removeStoredFiles,
  getBoardAccess,
  positionAt,
  requireBoardEdit,
  requireProjectManager,
} from "@/lib/tasks";
import { bgImageKey, GRADIENTS, LABEL_COLORS } from "@/lib/task-colors";
import { getStorage, logStorageError } from "@/lib/storage";
import type { FormState } from "@/lib/actions";
import type { Prisma } from "@prisma/client";
import { boardAudience, notifyCard, recordAction, subscribe } from "@/lib/task-events";
import { notifyInfo } from "@/lib/notify";
import { UserError } from "@/lib/user-error";

const refresh = () => revalidatePath("/taches", "layout");
const clean = (v: unknown, max = 200) => String(v ?? "").trim().slice(0, max);

/* ---------- Projets ---------- */

export async function createProject(_: FormState, fd: FormData): Promise<FormState> {
  const user = await requireUser();
  const name = clean(fd.get("name"), 120);
  if (!name) return { error: "Donnez un nom au projet." };
  const keys = Object.keys(GRADIENTS);
  const project = await db.taskProject.create({
    data: {
      name,
      background: keys[Math.floor(Math.random() * keys.length)],
      managers: { create: { userId: user.id } },
      boards: {
        create: {
          name: "Tableau principal",
          position: POSITION_GAP,
          members: { create: { userId: user.id, role: "EDITOR" } },
          lists: { create: DEFAULT_LISTS.map((n, i) => ({ name: n, position: (i + 1) * POSITION_GAP })) },
        },
      },
    },
    include: { boards: true },
  });
  refresh();
  redirect(`/taches/b/${project.boards[0].id}`);
}

export async function updateProject(projectId: string, _: FormState, fd: FormData): Promise<FormState> {
  const user = await requireUser();
  const { project } = await requireProjectManager(projectId, user);
  const name = clean(fd.get("name"), 120);
  if (!name) return { error: "Donnez un nom au projet." };
  const bg = clean(fd.get("background"), 40);
  // Image de fond (lot G) : « __image__ » la garde ; un dégradé la remplace et libère le fichier.
  const image = bgImageKey(project.background);
  const background = bg === "__image__" && image ? project.background : bg && GRADIENTS[bg] ? bg : null;
  await db.taskProject.update({
    where: { id: project.id },
    data: { name, description: clean(fd.get("description"), 2000) || null, background },
  });
  if (image && background !== project.background) await getStorage().delete(image).catch(logStorageError);
  refresh();
  return { ok: "Projet enregistré." };
}

export async function deleteProject(projectId: string) {
  const user = await requireUser();
  const { project } = await requireProjectManager(projectId, user);
  if (project.ownerId) throw new UserError("Le projet personnel ne peut pas être supprimé.");
  const keys = await attachmentKeys({ card: { board: { projectId: project.id } } });
  const bg = bgImageKey(project.background);
  if (bg) keys.push(bg);
  await db.taskProject.delete({ where: { id: project.id } });
  await removeStoredFiles(keys);
  refresh();
  redirect("/taches");
}

export async function toggleProjectFavorite(projectId: string, on: boolean) {
  const user = await requireUser();
  const where = { projectId_userId: { projectId, userId: user.id } };
  if (on) await db.taskProjectFavorite.upsert({ where, create: { projectId, userId: user.id }, update: {} });
  else await db.taskProjectFavorite.deleteMany({ where: { projectId, userId: user.id } });
  refresh();
}

export async function addProjectManager(projectId: string, _: FormState, fd: FormData): Promise<FormState> {
  const user = await requireUser();
  const { project } = await requireProjectManager(projectId, user);
  if (project.ownerId) return { error: "Le projet personnel n’a qu’un gestionnaire." };
  const target = await db.user.findFirst({ where: { id: clean(fd.get("userId"), 40), active: true } });
  if (!target) return { error: "Choisissez une personne." };
  await db.taskProjectManager.upsert({ where: { projectId_userId: { projectId, userId: target.id } }, create: { projectId, userId: target.id }, update: {} });
  refresh();
  return { ok: `${target.name} gère maintenant ce projet.` };
}

export async function removeProjectManager(projectId: string, userId: string) {
  const user = await requireUser();
  const { project } = await requireProjectManager(projectId, user);
  if (project.managers.length <= 1) throw new UserError("Le projet doit garder au moins un gestionnaire.");
  await db.taskProjectManager.deleteMany({ where: { projectId, userId } });
  refresh();
}

/* ---------- Tableaux ---------- */

export async function createBoard(projectId: string, _: FormState, fd: FormData): Promise<FormState> {
  const user = await requireUser();
  await requireProjectManager(projectId, user);
  const name = clean(fd.get("name"), 120);
  if (!name) return { error: "Donnez un nom au tableau." };
  const last = await db.taskBoard.findFirst({ where: { projectId }, orderBy: { position: "desc" } });
  const board = await db.taskBoard.create({
    data: {
      projectId,
      name,
      position: (last?.position ?? 0) + POSITION_GAP,
      members: { create: { userId: user.id, role: "EDITOR" } },
      lists: { create: DEFAULT_LISTS.map((n, i) => ({ name: n, position: (i + 1) * POSITION_GAP })) },
    },
  });
  refresh();
  redirect(`/taches/b/${board.id}`);
}

export async function renameBoard(boardId: string, name: string) {
  const user = await requireUser();
  const { manager } = await getBoardAccess(boardId, user).catch(() => ({ manager: false }));
  if (!manager) throw new UserError("Seuls les gestionnaires du projet peuvent renommer un tableau.");
  const n = clean(name, 120);
  if (!n) throw new UserError("Donnez un nom au tableau.");
  await db.taskBoard.update({ where: { id: boardId }, data: { name: n } });
  refresh();
}

export async function deleteBoard(boardId: string) {
  const user = await requireUser();
  const access = await getBoardAccess(boardId, user).catch(() => null);
  if (!access?.manager) throw new UserError("Seuls les gestionnaires du projet peuvent supprimer un tableau.");
  const count = await db.taskBoard.count({ where: { projectId: access.project.id } });
  if (access.project.ownerId && count <= 1) throw new UserError("Le projet personnel doit garder au moins un tableau.");
  const keys = await attachmentKeys({ card: { boardId } });
  await db.taskBoard.delete({ where: { id: boardId } });
  await removeStoredFiles(keys);
  refresh();
  redirect(`/taches/p/${access.project.id}`);
}

/** Cartes et éléments de checklist qu'une personne perdrait en quittant ce tableau (annoncé avant de la retirer). */
export async function boardMemberLoad(boardId: string, userId: string) {
  const user = await requireUser();
  const access = await getBoardAccess(boardId, user).catch(() => null);
  if (!access?.manager) throw new UserError("Seuls les gestionnaires du projet gèrent les membres.");
  return db.taskCardMember.count({ where: { userId, card: { boardId } } });
}

export async function setBoardMember(boardId: string, userId: string, role: "EDITOR" | "VIEWER" | null) {
  const user = await requireUser();
  const access = await getBoardAccess(boardId, user).catch(() => null);
  if (!access?.manager) throw new UserError("Seuls les gestionnaires du projet gèrent les membres.");
  if (access.project.ownerId) throw new UserError("Le projet personnel ne se partage pas : créez un projet pour travailler à plusieurs.");
  if (role === null) {
    await db.$transaction([
      db.taskBoardMember.deleteMany({ where: { boardId, userId } }),
      // Un ancien membre ne reste pas affecté aux cartes de ce tableau.
      db.taskCardMember.deleteMany({ where: { userId, card: { boardId } } }),
    ]);
  } else {
    const target = await db.user.findFirst({ where: { id: userId, active: true } });
    if (!target) throw new UserError("Cette personne n’existe pas ou est désactivée.");
    const already = await db.taskBoardMember.count({ where: { boardId, userId } });
    await db.taskBoardMember.upsert({ where: { boardId_userId: { boardId, userId } }, create: { boardId, userId, role }, update: { role } });
    if (!already && userId !== user.id)
      notifyInfo([userId], {
        title: `${user.name} vous a ajouté à un tableau de tâches`,
        intro: `${access.project.name} › ${access.board.name}, ${role === "EDITOR" ? "en modification" : "en lecture"}.`,
        cta: "Ouvrir le tableau",
        href: `/taches/b/${boardId}`,
      });
  }
  refresh();
}

/* ---------- Listes ---------- */

export async function createList(boardId: string, name: string) {
  const user = await requireUser();
  await requireBoardEdit(boardId, user);
  const n = clean(name, 120);
  if (!n) throw new UserError("Donnez un nom à la liste.");
  const last = await db.taskList.findFirst({ where: { boardId }, orderBy: { position: "desc" } });
  await db.taskList.create({ data: { boardId, name: n, position: (last?.position ?? 0) + POSITION_GAP } });
  refresh();
}

async function listForEdit(listId: string) {
  const user = await requireUser();
  const list = await db.taskList.findUnique({ where: { id: listId } });
  if (!list) throw new UserError("Cette liste n’existe plus.");
  await requireBoardEdit(list.boardId, user);
  return { user, list };
}

/** Contenu réel d'une liste, archives, corbeille et cartes masquées par un filtre comprises. */
export async function listContents(listId: string) {
  const { list } = await listForEdit(listId);
  const [active, archived, trashed] = await Promise.all([
    db.taskCard.count({ where: { listId: list.id, ...ACTIVE_CARD } }),
    db.taskCard.count({ where: { listId: list.id, archivedAt: { not: null }, trashedAt: null } }),
    db.taskCard.count({ where: { listId: list.id, trashedAt: { not: null } } }),
  ]);
  return { active, archived, trashed };
}

/** Valeur changée par quelqu'un d'autre depuis son affichage : on n'écrase pas son travail (audit du 28/12/2026). */
const CONFLICT = "Quelqu’un a modifié ce texte pendant votre saisie. Rien n’a été écrasé : comparez les deux versions, puis enregistrez de nouveau.";

export async function updateList(listId: string, data: { name?: string; color?: string | null }, expectedName?: string) {
  const { list } = await listForEdit(listId);
  if (data.name !== undefined && expectedName !== undefined && list.name !== expectedName) throw new UserError(CONFLICT);
  const patch: { name?: string; color?: string | null } = {};
  if (data.name !== undefined) {
    const n = clean(data.name, 120);
    if (!n) throw new UserError("Donnez un nom à la liste.");
    patch.name = n;
  }
  if (data.color !== undefined) patch.color = data.color && LABEL_COLORS[data.color] ? data.color : null;
  await db.taskList.update({ where: { id: list.id }, data: patch });
  refresh();
}

export async function deleteList(listId: string) {
  const { list } = await listForEdit(listId);
  // Seulement une liste vide (audit du 28/12/2026) : la suppression effaçait aussi les cartes archivées, à la corbeille
  // ou masquées par un filtre, sans les annoncer. La condition est revérifiée par la base au moment d'effacer.
  const r = await db.taskList.deleteMany({ where: { id: list.id, cards: { none: {} } } });
  if (r.count === 0) {
    const c = await listContents(listId);
    const parts = [c.active && `${c.active} carte${c.active > 1 ? "s" : ""} en cours`, c.archived && `${c.archived} archivée${c.archived > 1 ? "s" : ""}`, c.trashed && `${c.trashed} à la corbeille`].filter(Boolean);
    throw new UserError(`« ${list.name} » contient encore ${parts.join(", ")}. Déplacez ou supprimez ces cartes et videz la corbeille avant de supprimer la liste.`);
  }
  refresh();
}

export async function moveList(listId: string, index: number) {
  const { list } = await listForEdit(listId);
  const others = await db.taskList.findMany({ where: { boardId: list.boardId, id: { not: list.id } }, orderBy: { position: "asc" } });
  let pos = positionAt(others, index);
  if (pos === null) {
    await db.$transaction(others.map((l, i) => db.taskList.update({ where: { id: l.id }, data: { position: (i + 1) * POSITION_GAP } })));
    pos = positionAt(others.map((_, i) => ({ position: (i + 1) * POSITION_GAP })), index)!;
  }
  await db.taskList.update({ where: { id: list.id }, data: { position: pos } });
  refresh();
}

/* ---------- Cartes ---------- */

/** Crée une carte en haut de la liste (bouton « + Ajouter une carte » de l'en-tête). */
export async function createCard(listId: string, name: string) {
  const { user, list } = await listForEdit(listId);
  const n = clean(name, 500);
  if (!n) throw new UserError("Donnez un titre à la carte.");
  const first = await db.taskCard.findFirst({ where: { listId, ...ACTIVE_CARD }, orderBy: { position: "asc" } });
  const position = first ? first.position / 2 : POSITION_GAP;
  if (first && position < 1e-6) {
    const all = await db.taskCard.findMany({ where: { listId }, orderBy: { position: "asc" } });
    await db.$transaction(all.map((c, i) => db.taskCard.update({ where: { id: c.id }, data: { position: (i + 2) * POSITION_GAP } })));
  }
  const card = await db.taskCard.create({
    data: { boardId: list.boardId, listId, name: n, position: first && position < 1e-6 ? POSITION_GAP : position, creatorId: user.id },
  });
  await recordAction(card.id, user.id, "createCard", { list: list.name });
  await subscribe(card.id, user.id);
  refresh();
  return card.id;
}

async function cardForEdit(cardId: string) {
  const user = await requireUser();
  const card = await db.taskCard.findUnique({ where: { id: cardId } });
  if (!card) throw new UserError("Cette carte n’existe plus.");
  const access = await requireBoardEdit(card.boardId, user);
  return { user, card, access };
}

/** Carte à modifier : pas à la corbeille (il faut d'abord la restaurer). */
async function liveCardForEdit(cardId: string) {
  const r = await cardForEdit(cardId);
  if (r.card.trashedAt) throw new UserError("Cette carte est à la corbeille : restaurez-la d’abord.");
  return r;
}

/** Temps écoulé figé quand une carte sort du tableau : le chronomètre ne tourne plus dans les archives. */
const stoppedClock = (card: { stopwatchStartedAt: Date | null; stopwatchTotal: number }) => ({
  stopwatchStartedAt: null,
  stopwatchTotal: card.stopwatchTotal + (card.stopwatchStartedAt ? Math.max(0, Math.floor((Date.now() - card.stopwatchStartedAt.getTime()) / 1000)) : 0),
});

/** `expected` : valeurs affichées quand la personne a commencé à écrire ; si elles ont changé depuis, l'enregistrement est refusé. */
export async function updateCard(cardId: string, data: { name?: string; description?: string; dueDate?: string | null; dueCompleted?: boolean }, expected?: { name?: string; description?: string; dueDate?: string | null }) {
  const { card, user } = await liveCardForEdit(cardId);
  const patch: { name?: string; description?: string | null; dueDate?: Date | null; dueCompleted?: boolean; dueRemindedAt?: Date | null } = {};
  if (data.name !== undefined) {
    const n = clean(data.name, 500);
    if (!n) throw new UserError("Donnez un titre à la carte.");
    patch.name = n;
  }
  if (data.description !== undefined) patch.description = String(data.description).slice(0, 20000).trim() || null;
  if (data.dueDate !== undefined) {
    if (data.dueDate === null || data.dueDate === "") {
      patch.dueDate = null;
      patch.dueCompleted = false;
    } else {
      const d = new Date(data.dueDate);
      if (Number.isNaN(d.getTime())) throw new UserError("Date d’échéance invalide.");
      patch.dueDate = d;
    }
  }
  if (data.dueCompleted !== undefined) patch.dueCompleted = Boolean(data.dueCompleted);
  // Nouvelle échéance : le rappel repartira.
  if (patch.dueDate !== undefined && patch.dueDate?.getTime() !== card.dueDate?.getTime()) patch.dueRemindedAt = null;
  // Comparaison faite par la base, dans la même écriture : deux enregistrements simultanés ne s'écrasent pas.
  const unchanged: Prisma.TaskCardWhereInput[] = [];
  if (expected?.name !== undefined && patch.name !== undefined) unchanged.push({ name: expected.name });
  if (expected?.description !== undefined && patch.description !== undefined) unchanged.push(expected.description ? { description: expected.description } : { OR: [{ description: null }, { description: "" }] });
  // Échéance saisie à la minute : comparée à la minute (une carte importée peut porter des secondes).
  const minute = (d: Date | null) => (d ? Math.floor(d.getTime() / 60_000) : null);
  if (expected?.dueDate !== undefined && patch.dueDate !== undefined && minute(expected.dueDate ? new Date(expected.dueDate) : null) !== minute(card.dueDate)) throw new UserError(CONFLICT);
  const saved = await db.taskCard.updateMany({ where: { id: card.id, AND: unchanged }, data: patch });
  if (saved.count === 0) throw new UserError(CONFLICT);
  if (patch.name && patch.name !== card.name) await recordAction(card.id, user.id, "rename", { from: card.name, to: patch.name });
  if (patch.dueDate !== undefined && patch.dueDate?.getTime() !== card.dueDate?.getTime())
    await recordAction(card.id, user.id, patch.dueDate ? "setDue" : "removeDue", patch.dueDate ? { due: patch.dueDate.toISOString() } : {});
  if (patch.dueCompleted !== undefined && patch.dueCompleted !== card.dueCompleted && card.dueDate)
    await recordAction(card.id, user.id, patch.dueCompleted ? "completeDue" : "uncompleteDue");
  refresh();
}

/** Ce qui suit une carte sur un autre tableau : personnes ayant accès, étiquettes et champs de même nom. */
async function crossBoardPlan(cardId: string, toBoardId: string) {
  const [audience, members, labels, values, targetLabels, targetFields] = await Promise.all([
    boardAudience(toBoardId),
    db.taskCardMember.findMany({ where: { cardId }, include: { user: { select: { name: true } } } }),
    db.taskCardLabel.findMany({ where: { cardId }, include: { label: true } }),
    db.taskCustomFieldValue.findMany({ where: { cardId }, include: { field: true } }),
    db.taskLabel.findMany({ where: { boardId: toBoardId } }),
    db.taskCustomField.findMany({ where: { boardId: toBoardId } }),
  ]);
  const allowed = new Set(audience.map((u) => u.id));
  const same = (a: string | null, b: string | null) => (a ?? "").trim().toLowerCase() === (b ?? "").trim().toLowerCase();
  const keptLabels: string[] = [];
  const lost: string[] = members.filter((m) => !allowed.has(m.userId)).map((m) => `affectation de ${m.user.name}`);
  for (const l of labels) {
    const t = targetLabels.find((x) => same(x.name, l.label.name) && (x.name || x.color === l.label.color));
    if (t) keptLabels.push(t.id);
    else lost.push(`étiquette ${l.label.name ? `« ${l.label.name} »` : "sans nom"}`);
  }
  const keptValues: { fieldId: string; content: string }[] = [];
  for (const v of values) {
    const t = targetFields.find((x) => same(x.name, v.field.name));
    if (t) keptValues.push({ fieldId: t.id, content: v.content });
    else lost.push(`champ « ${v.field.name} » (${v.content.slice(0, 60)})`);
  }
  return { allowed, keptLabels: [...new Set(keptLabels)], keptValues: [...new Map(keptValues.map((v) => [v.fieldId, v])).values()], lost };
}

/** Annoncé avant de changer une carte de tableau (audit du 28/12/2026) : ce qu'elle perdrait. */
export async function moveCardLosses(cardId: string, toBoardId: string) {
  const { card, access, user } = await liveCardForEdit(cardId);
  if (card.boardId === toBoardId) return [];
  const target = await requireBoardEdit(toBoardId, user);
  if (target.project.id !== access.project.id) throw new UserError("Une carte ne peut changer que de tableau du même projet.");
  return (await crossBoardPlan(card.id, toBoardId)).lost;
}

/** Déplace une carte à l'index donné d'une liste, éventuellement sur un autre tableau du même projet. */
export async function moveCard(cardId: string, toListId: string, index: number) {
  const { user, card, access } = await liveCardForEdit(cardId);
  const list = await db.taskList.findUnique({ where: { id: toListId }, include: { board: true } });
  if (!list) throw new UserError("Cette liste n’existe plus.");
  const crossBoard = list.boardId !== card.boardId;
  if (crossBoard) {
    if (list.board.projectId !== access.project.id) throw new UserError("Une carte ne peut changer que de tableau du même projet.");
    await requireBoardEdit(list.boardId, user);
  }
  const others = await db.taskCard.findMany({ where: { listId: toListId, id: { not: card.id }, ...ACTIVE_CARD }, orderBy: { position: "asc" } });
  let pos = positionAt(others, index);
  if (pos === null) {
    await db.$transaction(others.map((c, i) => db.taskCard.update({ where: { id: c.id }, data: { position: (i + 1) * POSITION_GAP } })));
    pos = positionAt(others.map((_, i) => ({ position: (i + 1) * POSITION_GAP })), index)!;
  }
  if (crossBoard) {
    // Membres, étiquettes et champs sont propres à un tableau : on garde ceux qui existent aussi dans le tableau d'arrivée.
    const plan = await crossBoardPlan(card.id, list.boardId);
    await db.$transaction([
      db.taskCardLabel.deleteMany({ where: { cardId: card.id } }),
      db.taskCustomFieldValue.deleteMany({ where: { cardId: card.id } }),
      db.taskCardMember.deleteMany({ where: { cardId: card.id, userId: { notIn: [...plan.allowed] } } }),
      db.taskCardLabel.createMany({ data: plan.keptLabels.map((labelId) => ({ cardId: card.id, labelId })) }),
      db.taskCustomFieldValue.createMany({ data: plan.keptValues.map((v) => ({ ...v, cardId: card.id })) }),
      db.taskCard.update({ where: { id: card.id }, data: { listId: toListId, boardId: list.boardId, position: pos } }),
    ]);
  } else {
    await db.taskCard.update({ where: { id: card.id }, data: { listId: toListId, position: pos } });
  }
  if (toListId !== card.listId) {
    const from = await db.taskList.findUnique({ where: { id: card.listId } });
    const data = { fromList: from?.name ?? "", toList: list.name, ...(crossBoard ? { toBoard: list.board.name } : {}) };
    const action = await recordAction(card.id, user.id, "moveCard", data);
    await notifyCard({ cardId: card.id, actorId: user.id, type: "moveCard", actionId: action.id, data });
  }
  refresh();
}

export async function duplicateCard(cardId: string) {
  const { user, card } = await liveCardForEdit(cardId);
  const full = await db.taskCard.findUniqueOrThrow({ where: { id: card.id }, include: { fieldValues: true, labels: true, members: true, checklists: { include: { items: true } } } });
  const next = await db.taskCard.findFirst({ where: { listId: card.listId, position: { gt: card.position }, ...ACTIVE_CARD }, orderBy: { position: "asc" } });
  const copy = await db.taskCard.create({
    data: {
      boardId: card.boardId,
      listId: card.listId,
      name: `${card.name} (copie)`.slice(0, 500),
      description: card.description,
      dueDate: card.dueDate,
      position: next ? (card.position + next.position) / 2 : card.position + POSITION_GAP,
      creatorId: user.id,
      fieldValues: { create: full.fieldValues.map((v) => ({ fieldId: v.fieldId, content: v.content })) },
      sourceChannelId: card.sourceChannelId,
      labels: { create: full.labels.map((l) => ({ labelId: l.labelId })) },
      members: { create: full.members.map((m) => ({ userId: m.userId })) },
      checklists: {
        create: full.checklists.map((cl) => ({
          name: cl.name,
          position: cl.position,
          hideCompleted: cl.hideCompleted,
          items: { create: cl.items.map((i) => ({ name: i.name, position: i.position, done: i.done, assigneeId: i.assigneeId })) },
        })),
      },
    },
  });
  await recordAction(copy.id, user.id, "createCard", { list: (await db.taskList.findUnique({ where: { id: card.listId } }))?.name ?? "" });
  await subscribe(copy.id, user.id);
  refresh();
  return copy.id;
}

/** « Supprimer » met la carte à la corbeille du tableau ; elle reste restaurable jusqu'à sa suppression définitive. */
export async function deleteCard(cardId: string) {
  const { card, user } = await cardForEdit(cardId);
  await db.taskCard.update({ where: { id: card.id }, data: { trashedAt: new Date(), ...stoppedClock(card) } });
  await recordAction(card.id, user.id, "trashCard");
  refresh();
}

export async function archiveCard(cardId: string) {
  const { card, user } = await liveCardForEdit(cardId);
  await db.taskCard.update({ where: { id: card.id }, data: { archivedAt: new Date(), ...stoppedClock(card) } });
  await recordAction(card.id, user.id, "archiveCard");
  refresh();
}

/** Sort une carte des archives ou de la corbeille, à sa place dans sa liste. */
export async function restoreCard(cardId: string) {
  const { card, user } = await cardForEdit(cardId);
  await db.taskCard.update({ where: { id: card.id }, data: { archivedAt: null, trashedAt: null } });
  await recordAction(card.id, user.id, "restoreCard");
  refresh();
}

/** Suppression définitive (depuis la corbeille). */
export async function purgeCard(cardId: string) {
  const { card } = await cardForEdit(cardId);
  if (!card.trashedAt) throw new UserError("Mettez d’abord la carte à la corbeille.");
  const keys = await attachmentKeys({ cardId: card.id });
  await db.taskCard.delete({ where: { id: card.id } });
  await removeStoredFiles(keys);
  refresh();
}

/** `upTo` : cartes affichées dans la corbeille au moment du clic ; celles jetées entre-temps par un collègue restent. */
export async function emptyTrash(boardId: string, upTo?: string) {
  const user = await requireUser();
  await requireBoardEdit(boardId, user);
  const limit = upTo ? new Date(upTo) : new Date();
  const trashedAt = { not: null, lte: Number.isNaN(limit.getTime()) ? new Date() : limit };
  const keys = await attachmentKeys({ card: { boardId, trashedAt } });
  const r = await db.taskCard.deleteMany({ where: { boardId, trashedAt } });
  await removeStoredFiles(keys);
  refresh();
  return r.count;
}

/** Archive toutes les cartes d'une liste (menu ⋯ de la liste). */
export async function archiveListCards(listId: string) {
  const { list, user } = await listForEdit(listId);
  const cards = await db.taskCard.findMany({ where: { listId: list.id, ...ACTIVE_CARD }, select: { id: true, stopwatchStartedAt: true, stopwatchTotal: true } });
  const now = new Date();
  await db.$transaction([
    db.taskCard.updateMany({ where: { id: { in: cards.map((c) => c.id) } }, data: { archivedAt: now } }),
    ...cards.filter((c) => c.stopwatchStartedAt).map((c) => db.taskCard.update({ where: { id: c.id }, data: stoppedClock(c) })),
  ]);
  await db.taskAction.createMany({ data: cards.map((c) => ({ cardId: c.id, userId: user.id, type: "archiveCard", data: {} })) });
  refresh();
  return cards.length;
}

/* ---------- Chronomètre ---------- */

export async function setStopwatch(cardId: string, action: "start" | "stop" | "reset") {
  const { card } = await liveCardForEdit(cardId);
  const elapsed = card.stopwatchStartedAt ? Math.max(0, Math.floor((Date.now() - card.stopwatchStartedAt.getTime()) / 1000)) : 0;
  const data =
    action === "start"
      ? card.stopwatchStartedAt ? {} : { stopwatchStartedAt: new Date() }
      : action === "stop"
        ? { stopwatchStartedAt: null, stopwatchTotal: card.stopwatchTotal + elapsed }
        : { stopwatchStartedAt: null, stopwatchTotal: 0 };
  await db.taskCard.update({ where: { id: card.id }, data });
  refresh();
}

/** Corrige le temps cumulé (format h:mm ou minutes). */
export async function editStopwatch(cardId: string, value: string) {
  const { card } = await liveCardForEdit(cardId);
  const m = /^\s*(\d{1,4})(?::([0-5]?\d))?(?::([0-5]?\d))?\s*$/.exec(value);
  if (!m) throw new UserError("Durée invalide : écrivez par exemple 1:30 (1 h 30).");
  const seconds = m[2] === undefined ? Number(m[1]) * 60 : Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3] ?? 0);
  await db.taskCard.update({ where: { id: card.id }, data: { stopwatchTotal: seconds, stopwatchStartedAt: card.stopwatchStartedAt ? new Date() : null } });
  refresh();
}

/* ---------- Champs personnalisés ---------- */

export async function createCustomField(boardId: string, name: string) {
  const user = await requireUser();
  await requireBoardEdit(boardId, user);
  const n = clean(name, 80);
  if (!n) throw new UserError("Donnez un nom au champ.");
  await assertFieldNameFree(boardId, n);
  const last = await db.taskCustomField.findFirst({ where: { boardId }, orderBy: { position: "desc" } });
  await db.taskCustomField.create({ data: { boardId, name: n, position: (last?.position ?? 0) + POSITION_GAP } });
  refresh();
}

/** Deux champs de même nom sur un tableau : on ne savait plus lequel remplir. */
async function assertFieldNameFree(boardId: string, name: string, exceptId?: string) {
  const same = await db.taskCustomField.count({ where: { boardId, name: { equals: name, mode: "insensitive" }, ...(exceptId ? { id: { not: exceptId } } : {}) } });
  if (same) throw new UserError(`Le champ « ${name} » existe déjà sur ce tableau.`);
}

async function fieldForEdit(fieldId: string) {
  const user = await requireUser();
  const f = await db.taskCustomField.findUnique({ where: { id: fieldId } });
  if (!f) throw new UserError("Ce champ n’existe plus.");
  await requireBoardEdit(f.boardId, user);
  return f;
}

export async function updateCustomField(fieldId: string, data: { name?: string; showOnCard?: boolean }) {
  const f = await fieldForEdit(fieldId);
  const patch: { name?: string; showOnCard?: boolean } = {};
  if (data.name !== undefined) {
    const n = clean(data.name, 80);
    if (!n) throw new UserError("Donnez un nom au champ.");
    await assertFieldNameFree(f.boardId, n, f.id);
    patch.name = n;
  }
  if (data.showOnCard !== undefined) patch.showOnCard = Boolean(data.showOnCard);
  await db.taskCustomField.update({ where: { id: f.id }, data: patch });
  refresh();
}

export async function deleteCustomField(fieldId: string) {
  const f = await fieldForEdit(fieldId);
  await db.taskCustomField.delete({ where: { id: f.id } });
  refresh();
}

export async function setCustomFieldValue(cardId: string, fieldId: string, content: string, expected?: string) {
  const { card } = await liveCardForEdit(cardId);
  if (expected !== undefined) {
    const now = await db.taskCustomFieldValue.findUnique({ where: { cardId_fieldId: { cardId: card.id, fieldId } }, select: { content: true } });
    if ((now?.content ?? "") !== expected) throw new UserError(CONFLICT);
  }
  const f = await db.taskCustomField.findUnique({ where: { id: fieldId } });
  if (!f || f.boardId !== card.boardId) throw new UserError("Ce champ n’existe plus.");
  const v = String(content ?? "").trim().slice(0, 2000);
  if (v) await db.taskCustomFieldValue.upsert({ where: { cardId_fieldId: { cardId: card.id, fieldId } }, create: { cardId: card.id, fieldId, content: v }, update: { content: v } });
  else await db.taskCustomFieldValue.deleteMany({ where: { cardId: card.id, fieldId } });
  refresh();
}

export async function toggleCardMember(cardId: string, userId: string, on: boolean) {
  const { card, access, user } = await liveCardForEdit(cardId);
  if (on) {
    const allowed = access.board.members.some((m) => m.userId === userId) || access.project.managers.some((m) => m.userId === userId) || access.project.ownerId === userId;
    if (!allowed) throw new UserError("Cette personne n’a pas accès au tableau.");
    if (!(await db.user.count({ where: { id: userId, active: true } }))) throw new UserError("Ce compte est désactivé.");
    const existing = await db.taskCardMember.findUnique({ where: { cardId_userId: { cardId: card.id, userId } } });
    if (!existing) {
      await db.taskCardMember.create({ data: { cardId: card.id, userId } });
      const target = await db.user.findUnique({ where: { id: userId }, select: { name: true } });
      const action = await recordAction(card.id, user.id, "addMember", { userId, name: target?.name ?? "" });
      await notifyCard({ cardId: card.id, actorId: user.id, type: "addMember", to: [userId], actionId: action.id });
    }
  } else {
    const r = await db.taskCardMember.deleteMany({ where: { cardId: card.id, userId } });
    if (r.count) {
      const target = await db.user.findUnique({ where: { id: userId }, select: { name: true } });
      await recordAction(card.id, user.id, "removeMember", { userId, name: target?.name ?? "" });
    }
  }
  refresh();
}

export async function toggleCardLabel(cardId: string, labelId: string, on: boolean) {
  const { card } = await liveCardForEdit(cardId);
  const label = await db.taskLabel.findUnique({ where: { id: labelId } });
  if (!label || label.boardId !== card.boardId) throw new UserError("Cette étiquette n’existe plus.");
  if (on) await db.taskCardLabel.upsert({ where: { cardId_labelId: { cardId: card.id, labelId } }, create: { cardId: card.id, labelId }, update: {} });
  else await db.taskCardLabel.deleteMany({ where: { cardId: card.id, labelId } });
  refresh();
}

/* ---------- Étiquettes ---------- */

export async function createLabel(boardId: string, name: string, color: string) {
  const user = await requireUser();
  await requireBoardEdit(boardId, user);
  if (!LABEL_COLORS[color]) throw new UserError("Couleur inconnue.");
  const last = await db.taskLabel.findFirst({ where: { boardId }, orderBy: { position: "desc" } });
  const label = await db.taskLabel.create({ data: { boardId, name: clean(name, 60) || null, color, position: (last?.position ?? 0) + POSITION_GAP } });
  refresh();
  return label.id;
}

export async function updateLabel(labelId: string, name: string, color: string) {
  const user = await requireUser();
  const label = await db.taskLabel.findUnique({ where: { id: labelId } });
  if (!label) throw new UserError("Cette étiquette n’existe plus.");
  await requireBoardEdit(label.boardId, user);
  if (!LABEL_COLORS[color]) throw new UserError("Couleur inconnue.");
  await db.taskLabel.update({ where: { id: labelId }, data: { name: clean(name, 60) || null, color } });
  refresh();
}

export async function deleteLabel(labelId: string) {
  const user = await requireUser();
  const label = await db.taskLabel.findUnique({ where: { id: labelId } });
  if (!label) return;
  await requireBoardEdit(label.boardId, user);
  await db.taskLabel.delete({ where: { id: labelId } });
  refresh();
}

