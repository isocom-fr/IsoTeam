import "server-only";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { findMentions, mailTaskNotifications } from "@/lib/notify";

/** Personnes ayant accès à un tableau : propriétaire du projet personnel, gestionnaires, membres. */
export async function boardAudience(boardId: string) {
  const board = await db.taskBoard.findUnique({
    where: { id: boardId },
    include: {
      project: { include: { managers: { include: { user: true } }, owner: true } },
      members: { include: { user: true } },
    },
  });
  if (!board) return [];
  const map = new Map<string, { id: string; name: string; active: boolean }>();
  if (board.project.owner) map.set(board.project.owner.id, board.project.owner);
  if (!board.project.ownerId) {
    for (const m of board.project.managers) map.set(m.userId, m.user);
    for (const m of board.members) map.set(m.userId, m.user);
  }
  return [...map.values()].filter((u) => u.active);
}

export async function recordAction(cardId: string, userId: string | null, type: string, data: Prisma.InputJsonValue = {}) {
  return db.taskAction.create({ data: { cardId, userId, type, data } });
}

export async function subscribe(cardId: string, userId: string) {
  await db.taskCardSubscription.upsert({
    where: { cardId_userId: { cardId, userId } },
    create: { cardId, userId },
    update: {},
  });
}

type NotifyInput = {
  cardId: string;
  actorId: string;
  type: "comment" | "mention" | "addMember" | "moveCard" | "assignItem";
  /** Destinataires explicites ; sinon abonnés et membres de la carte */
  to?: string[];
  commentId?: string;
  actionId?: string;
  data?: Prisma.InputJsonValue;
  /** Personnes déjà notifiées par un autre biais (mention) */
  skip?: Set<string>;
};

/** Crée les notifications (Notifications d'IsoTeams) et programme les e-mails. Jamais à l'auteur ni à qui n'a plus accès. */
export async function notifyCard(input: NotifyInput) {
  const card = await db.taskCard.findUnique({
    where: { id: input.cardId },
    include: { subscribers: true, members: true },
  });
  if (!card) return new Set<string>();
  const audience = new Set((await boardAudience(card.boardId)).map((u) => u.id));
  const raw = input.to ?? [...card.subscribers.map((s) => s.userId), ...card.members.map((m) => m.userId)];
  const ids = [...new Set(raw)].filter((id) => id !== input.actorId && audience.has(id) && !input.skip?.has(id));
  if (ids.length === 0) return new Set<string>();
  const created = await db.$transaction(
    ids.map((userId) =>
      db.taskNotification.create({
        data: {
          userId,
          creatorId: input.actorId,
          cardId: card.id,
          type: input.type,
          commentId: input.commentId,
          actionId: input.actionId,
          data: input.data ?? {},
        },
        select: { id: true },
      }),
    ),
  );
  mailTaskNotifications(created.map((c) => c.id));
  return new Set(ids);
}

/** Commentaire : mentions d'abord (« @Prénom Nom » d'une personne du tableau), puis abonnés et membres. */
export async function notifyComment(cardId: string, boardId: string, actorId: string, commentId: string, text: string) {
  const audience = await boardAudience(boardId);
  const mentioned = findMentions(text, audience).map((u) => u.id).filter((id) => id !== actorId);
  const done = mentioned.length ? await notifyCard({ cardId, actorId, type: "mention", to: mentioned, commentId }) : new Set<string>();
  await notifyCard({ cardId, actorId, type: "comment", commentId, skip: done });
}
