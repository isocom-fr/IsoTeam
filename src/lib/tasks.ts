import "server-only";
import { notFound } from "next/navigation";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { UserError } from "@/lib/user-error";

/**
 * Tâches : droits d'accès (repris de Planka 2.x).
 * - Projet personnel (ownerId) : visible de son seul propriétaire, jamais des autres, même administrateurs.
 * - Gestionnaire de projet : voit et administre tous les tableaux du projet.
 * - Membre d'un tableau : EDITOR modifie les cartes et listes, VIEWER lit seulement.
 */

export const POSITION_GAP = 65536;

type U = { id: string };

/** Projets visibles : les miens (personnel), ceux que je gère, ceux dont je suis membre d'au moins un tableau. */
export function visibleProjectsWhere(userId: string): Prisma.TaskProjectWhereInput {
  return {
    OR: [
      { ownerId: userId },
      { ownerId: null, managers: { some: { userId } } },
      { ownerId: null, boards: { some: { members: { some: { userId } } } } },
    ],
  };
}

/** Tableaux visibles d'un projet donné pour cette personne. */
export function visibleBoardsWhere(userId: string, manager: boolean): Prisma.TaskBoardWhereInput {
  return manager ? {} : { members: { some: { userId } } };
}

export async function getProjectAccess(projectId: string, user: U) {
  const project = await db.taskProject.findUnique({
    where: { id: projectId },
    include: { managers: { include: { user: true } } },
  });
  if (!project) notFound();
  if (project.ownerId && project.ownerId !== user.id) notFound();
  const manager = project.ownerId === user.id || project.managers.some((m) => m.userId === user.id);
  if (!manager) {
    const member = await db.taskBoardMember.findFirst({ where: { userId: user.id, board: { projectId } } });
    if (!member) notFound();
  }
  return { project, manager };
}

export async function getBoardAccess(boardId: string, user: U) {
  const board = await db.taskBoard.findUnique({
    where: { id: boardId },
    include: { project: { include: { managers: true } }, members: { include: { user: true } } },
  });
  if (!board) notFound();
  const p = board.project;
  if (p.ownerId && p.ownerId !== user.id) notFound();
  const manager = p.ownerId === user.id || p.managers.some((m) => m.userId === user.id);
  const membership = board.members.find((m) => m.userId === user.id);
  if (!manager && !membership) notFound();
  const canEdit = manager || membership?.role === "EDITOR";
  return { board, project: p, manager, canEdit };
}

/** Variante pour les actions serveur : lève une erreur lisible au lieu d'un 404. */
export async function requireBoardEdit(boardId: string, user: U) {
  const access = await getBoardAccess(boardId, user).catch(() => null);
  if (!access) throw new UserError("Ce tableau n’existe plus ou ne vous est pas accessible.");
  if (!access.canEdit) throw new UserError("Vous n’avez qu’un accès en lecture à ce tableau.");
  return access;
}

export async function requireProjectManager(projectId: string, user: U) {
  const access = await getProjectAccess(projectId, user).catch(() => null);
  if (!access?.manager) throw new UserError("Seuls les gestionnaires du projet peuvent faire cela.");
  return access;
}

export const DEFAULT_LISTS = ["À faire", "En cours", "Terminé"] as const;
const DEFAULT_LIST_COLORS = ["dark-granite", "lagoon-blue", "bright-moss"];

/** Crée le projet personnel « Mes tâches » (un tableau, trois listes) s'il n'existe pas encore. */
export async function ensurePersonalProject(user: U) {
  const existing = await db.taskProject.findUnique({ where: { ownerId: user.id }, include: { boards: { orderBy: { position: "asc" }, take: 1 } } });
  if (existing) return existing;
  return db.taskProject
    .create({
      data: {
        name: "Mes tâches",
        ownerId: user.id,
        background: "blue-steel",
        managers: { create: { userId: user.id } },
        boards: {
          create: {
            name: "Mes tâches",
            position: POSITION_GAP,
            lists: { create: DEFAULT_LISTS.map((name, i) => ({ name, position: (i + 1) * POSITION_GAP, color: DEFAULT_LIST_COLORS[i] })) },
          },
        },
      },
      include: { boards: { orderBy: { position: "asc" }, take: 1 } },
    })
    .catch(async (e) => {
      // Création simultanée (deux onglets) : l'autre requête a gagné.
      const again = await db.taskProject.findUnique({ where: { ownerId: user.id }, include: { boards: { orderBy: { position: "asc" }, take: 1 } } });
      if (again) return again;
      throw e;
    });
}

/**
 * Position pour insérer un élément à l'index `index` d'une liste triée (sans l'élément déplacé).
 * Renvoie null si l'écart est devenu trop petit : il faut alors renuméroter.
 */
export function positionAt(sorted: { position: number }[], index: number): number | null {
  const i = Math.max(0, Math.min(index, sorted.length));
  const before = sorted[i - 1]?.position;
  const after = sorted[i]?.position;
  if (before === undefined && after === undefined) return POSITION_GAP;
  if (before === undefined) return after! / 2 > 1e-6 ? after! / 2 : null;
  if (after === undefined) return before + POSITION_GAP;
  const mid = (before + after) / 2;
  return mid - before > 1e-6 ? mid : null;
}

/** Dates d'échéance : « Aujourd'hui », « Demain », sinon JJ/MM, en heure de Paris. */
export function dueState(due: Date, completed: boolean, now = new Date()) {
  if (completed) return "done" as const;
  if (due.getTime() < now.getTime()) return "late" as const;
  if (due.getTime() - now.getTime() < 24 * 3600 * 1000) return "soon" as const;
  return "later" as const;
}

/** Carte et droits associés ; `edit` exige le droit de modifier le tableau. Erreur lisible si refus. */
export async function requireCard(cardId: string, user: U, edit: boolean) {
  const card = await db.taskCard.findUnique({ where: { id: cardId } });
  if (!card) throw new UserError("Cette carte n’existe plus.");
  const access = await getBoardAccess(card.boardId, user).catch(() => null);
  if (!access) throw new UserError("Cette carte n’existe plus ou ne vous est pas accessible.");
  if (edit && !access.canEdit) throw new UserError("Vous n’avez qu’un accès en lecture à ce tableau.");
  return { card, ...access };
}

/** Carte modifiable ou commentable : pas à la corbeille (audit du 23/12/2026 : il faut d'abord la restaurer). */
export async function requireLiveCard(cardId: string, user: U, edit: boolean) {
  const r = await requireCard(cardId, user, edit);
  if (r.card.trashedAt) throw new UserError("Cette carte est à la corbeille : restaurez-la d’abord.");
  return r;
}

/** Tableaux dont la personne peut voir les cartes (recherche, notifications). */
export function readableBoardsWhere(userId: string): Prisma.TaskBoardWhereInput {
  return {
    OR: [
      { project: { ownerId: userId } },
      { project: { ownerId: null, managers: { some: { userId } } } },
      { project: { ownerId: null }, members: { some: { userId } } },
    ],
  };
}

/** Clés de stockage des pièces jointes concernées par une suppression (à effacer du stockage après la base). */
export async function attachmentKeys(where: Prisma.TaskAttachmentWhereInput) {
  const rows = await db.taskAttachment.findMany({ where: { ...where, storageKey: { not: null } }, select: { storageKey: true } });
  return rows.map((r) => r.storageKey!);
}

export async function removeStoredFiles(keys: string[]) {
  if (keys.length === 0) return;
  const { getStorage } = await import("@/lib/storage");
  const storage = getStorage();
  await Promise.all(keys.map((k) => storage.delete(k).catch((e) => console.error("[tâches] fichier non supprimé", k, e))));
}

/** Cartes affichées sur le tableau : ni archivées ni à la corbeille. */
export const ACTIVE_CARD = { archivedAt: null, trashedAt: null } satisfies Prisma.TaskCardWhereInput;

/** Durée affichée du chronomètre (h:mm:ss). */
export function stopwatchSeconds(total: number, startedAt: Date | null, now = new Date()) {
  return total + (startedAt ? Math.max(0, Math.floor((now.getTime() - startedAt.getTime()) / 1000)) : 0);
}

/** Cartes où je suis membre, sur les tableaux auxquels j'ai encore accès (non archivées, hors corbeille). */
export function myCardsWhere(userId: string) {
  return {
    members: { some: { userId } },
    archivedAt: null,
    trashedAt: null,
    board: {
      project: { OR: [{ ownerId: userId }, { ownerId: null }] },
      OR: [{ members: { some: { userId } } }, { project: { managers: { some: { userId } } } }],
    },
  } satisfies Prisma.TaskCardWhereInput;
}
