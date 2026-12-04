import "server-only";
import { after } from "next/server";
import { db } from "@/lib/db";
import { enqueue, processOutbox, type QueuedMail } from "@/lib/mail/outbox";
import { renderMail, type MailContent } from "@/lib/mail/template";
import { plainText } from "@/lib/emojis";
import { getPolicies, wants } from "@/lib/mail/policy";

/** Un message de conversation privée ne génère qu'un e-mail par destinataire et par conversation toutes les 30 minutes. */
const CHAT_THROTTLE_MS = 30 * 60_000;

type Recipient = { id: string; email: string; active: boolean };

function mail(r: Recipient, kind: string, subject: string, content: MailContent, dedupeKey?: string): QueuedMail {
  return { userId: r.id, to: r.email, subject, kind, dedupeKey, href: content.href, ...renderMail(content) };
}

/**
 * Programme l'envoi après la réponse HTTP. L'e-mail est d'abord écrit dans la file (EmailOutbox) ;
 * si l'envoi échoue ou que le serveur s'arrête, le prochain passage du processeur le reprend.
 */
function schedule(work: () => Promise<QueuedMail[]>) {
  after(async () => {
    try {
      const mails = await work();
      await enqueue(mails);
      await processOutbox();
    } catch (err) {
      console.error("[notify]", err);
    }
  });
}

/** Personnes mentionnées : le texte contient « @Prénom Nom » d'un membre de l'équipe. */
export function findMentions<T extends { name: string }>(body: string, members: T[]) {
  // Noms les plus longs d'abord : « @Marc Dupont » ne doit pas aussi mentionner « Marc ».
  const taken: boolean[] = new Array(body.length).fill(false);
  const found = new Set<T>();
  for (const m of [...members].sort((a, b) => b.name.length - a.name.length)) {
    const token = "@" + m.name;
    for (let i = body.indexOf(token); i >= 0; i = body.indexOf(token, i + 1)) {
      const end = i + token.length;
      if (taken[i] || /[\p{L}\p{N}]/u.test(body[end] ?? "")) continue; // déjà pris, ou « @Marcel » pour « Marc »
      taken.fill(true, i, end);
      found.add(m);
    }
  }
  return members.filter((m) => found.has(m));
}

/** Mentions collectives reconnues dans tous les canaux. */
export const TEAM_HANDLES = ["canal", "équipe", "equipe"];

/**
 * Mentions de groupe présentes dans le texte : « @canal », « @équipe » ou « @<identifiant> » d'un groupe défini par l'administrateur.
 * Insensible à la casse ; « @prodution » ne déclenche pas « @prod ».
 */
export function findGroupMentions(body: string, handles: string[]) {
  const lower = body.toLowerCase();
  const found = new Set<string>();
  for (const h of handles) {
    const token = "@" + h.toLowerCase();
    for (let i = lower.indexOf(token); i >= 0; i = lower.indexOf(token, i + 1)) {
      if (/[\p{L}\p{N}_-]/u.test(lower[i + token.length] ?? "")) continue;
      if (i > 0 && /[\p{L}\p{N}]/u.test(lower[i - 1])) continue; // adresse e-mail, pas une mention
      found.add(h);
      break;
    }
  }
  return found;
}

const tag = (important: boolean) => (important ? "[Important] " : "");

/** Nouvelle publication ou réponse dans un canal : mentions et réponses à « mes » conversations. */
export function notifyChannelMessage(messageId: string) {
  schedule(async () => {
    const msg = await db.message.findUnique({
      where: { id: messageId },
      include: {
        author: true,
        channel: { include: { team: { include: { memberships: { include: { user: true } } } } } },
        parent: { include: { replies: { select: { authorId: true } } } },
      },
    });
    if (!msg || msg.deletedAt) return [];
    const { channel, author } = msg;
    const team = channel.team;
    const members = team.memberships.map((m) => m.user).filter((u) => u.active && u.id !== author.id);
    const rootId = msg.parentId ?? msg.id;
    const href = `/t/${team.slug}/${channel.slug}/fil/${rootId}`;
    const where = `${team.name} › ${channel.name}`;
    const out: QueuedMail[] = [];
    const done = new Set<string>();
    const policies = await getPolicies();

    // Mentions nominatives, puis @canal / @équipe (tous les membres) et groupes de l'administrateur.
    const mentioned = new Map(findMentions(msg.body, members).map((u) => [u.id, u]));
    const groups = await db.mentionGroup.findMany({ select: { handle: true, members: { select: { userId: true } } } });
    const hits = findGroupMentions(msg.body, [...TEAM_HANDLES, ...groups.map((g) => g.handle)]);
    const everyone = TEAM_HANDLES.some((h) => hits.has(h));
    const groupIds = new Set(groups.filter((g) => hits.has(g.handle)).flatMap((g) => g.members.map((x) => x.userId)));
    for (const u of members) if (everyone || groupIds.has(u.id)) mentioned.set(u.id, u);

    for (const u of mentioned.values()) {
      done.add(u.id);
      if (!wants(u, "mention", policies)) continue;
      out.push(
        mail(u, "mention", `${tag(msg.important)}${author.name} vous a mentionné dans ${channel.name}`, {
          title: `${author.name} vous a mentionné`,
          intro: `Dans ${where}${msg.subject ? `, « ${msg.subject} »` : ""} :`,
          quote: plainText(msg.body),
          cta: "Ouvrir la conversation",
          href,
        }, messageId),
      );
    }

    if (msg.parent) {
      const involved = new Set([msg.parent.authorId, ...msg.parent.replies.map((r) => r.authorId)]);
      for (const u of members) {
        if (done.has(u.id) || !involved.has(u.id) || !wants(u, "reply", policies)) continue;
        const own = u.id === msg.parent.authorId;
        out.push(
          mail(u, "reply", `${tag(msg.important)}${author.name} a répondu ${own ? "à votre publication" : "à une conversation suivie"}`, {
            title: `Nouvelle réponse de ${author.name}`,
            intro: `${own ? "À votre publication" : "Dans une conversation à laquelle vous avez participé"}${msg.parent.subject ? ` « ${msg.parent.subject} »` : ""}, ${where} :`,
            quote: plainText(msg.body),
            cta: "Voir la réponse",
            href,
          }, messageId),
        );
      }
    }
    return out;
  });
}

/** Message privé (conversation) : un e-mail au plus toutes les 30 minutes par conversation. */
export function notifyChatMessage(conversationId: string, authorId: string, body: string, important = false) {
  schedule(async () => {
    const conv = await db.conversation.findUnique({
      where: { id: conversationId },
      include: { members: { include: { user: true } } },
    });
    if (!conv) return [];
    const author = conv.members.find((m) => m.userId === authorId)?.user;
    if (!author) return [];
    const since = new Date(Date.now() - CHAT_THROTTLE_MS);
    const recentlyMailed = new Set(
      (
        await db.emailOutbox.findMany({
          where: { kind: "chat", dedupeKey: conversationId, createdAt: { gt: since } },
          select: { userId: true },
        })
      ).map((r) => r.userId),
    );
    const out: QueuedMail[] = [];
    const policies = await getPolicies();
    for (const { user: u } of conv.members) {
      if (u.id === authorId || !u.active || !wants(u, "chat", policies) || (!important && recentlyMailed.has(u.id))) continue; // un message Important passe outre la limite de 30 min
      const label = conv.isGroup ? (conv.title ?? "une conversation de groupe") : null;
      out.push(
        mail(u, "chat", tag(important) + (label ? `Nouveau message dans ${label}` : `Nouveau message de ${author.name}`), {
          title: label ? `${author.name} a écrit dans ${label}` : `${author.name} vous a écrit`,
          intro: "Message reçu dans IsoTeams :",
          quote: plainText(body),
          cta: "Répondre",
          href: `/conversations/${conversationId}`,
        }, conversationId),
      );
    }
    return out;
  });
}

/** Ajout à une équipe (par un propriétaire ou un administrateur). */
export function notifyTeamAdded(userIds: string[], teamId: string, byUserId: string) {
  if (userIds.length === 0) return;
  schedule(async () => {
    const [team, by, users, policies] = await Promise.all([
      db.team.findUnique({ where: { id: teamId } }),
      db.user.findUnique({ where: { id: byUserId } }),
      db.user.findMany({ where: { id: { in: userIds }, active: true } }),
      getPolicies(),
    ]);
    if (!team) return [];
    return users
      .filter((u) => u.id !== byUserId && wants(u, "teamAdded", policies))
      .map((u) =>
        mail(u, "team", `Vous avez été ajouté à l’équipe ${team.name}`, {
          title: `Bienvenue dans ${team.name}`,
          intro: `${by?.name ?? "Un administrateur"} vous a ajouté à l’équipe ${team.name}.`,
          cta: "Ouvrir l’équipe",
          href: `/t/${team.slug}`,
        }, teamId),
      );
  });
}

/** Notifications de tâches déjà enregistrées (TaskNotification) : un e-mail par notification, selon les préférences. */
export function mailTaskNotifications(ids: string[]) {
  if (ids.length === 0) return;
  schedule(async () => {
    const [rows, policies] = await Promise.all([
      db.taskNotification.findMany({
        where: { id: { in: ids } },
        include: { user: true, creator: true, comment: true, card: { include: { list: true, board: { include: { project: true } } } } },
      }),
      getPolicies(),
    ]);
    return rows
      .filter((n) => n.user.active && wants(n.user, "task", policies))
      .map((n) => {
        const who = n.creator?.name ?? "Quelqu’un";
        const where = `${n.card.board.project.ownerId ? "Mes tâches" : n.card.board.project.name} › ${n.card.board.name} › ${n.card.list.name}`;
        const href = `/taches/b/${n.card.boardId}?carte=${n.cardId}`;
        const d = (n.data ?? {}) as { toList?: string; fromList?: string };
        const t = taskNotificationText(n.type, who, n.card.name, d);
        return mail(n.user, "task", t.subject, {
          title: t.title,
          intro: `${where} :`,
          quote: n.comment ? plainText(n.comment.text) : n.card.name,
          cta: "Ouvrir la carte",
          href,
        }, n.id);
      });
  });
}

export function taskNotificationText(type: string, who: string, card: string, d: { toList?: string; fromList?: string }) {
  switch (type) {
    case "mention":
      return { subject: `${who} vous a mentionné sur « ${card} »`, title: `${who} vous a mentionné dans un commentaire`, verb: `${who.split(" ")[0]} vous a mentionné` };
    case "comment":
      return { subject: `${who} a commenté « ${card} »`, title: `Nouveau commentaire de ${who}`, verb: `${who.split(" ")[0]} a commenté une carte` };
    case "addMember":
      return { subject: `${who} vous a affecté à « ${card} »`, title: `${who} vous a affecté à une carte`, verb: `${who.split(" ")[0]} vous a affecté à une carte` };
    case "moveCard":
      return { subject: `${who} a déplacé « ${card} » vers ${d.toList ?? "une autre liste"}`, title: `Carte déplacée vers ${d.toList ?? "une autre liste"}`, verb: `${who.split(" ")[0]} a déplacé une carte vers ${d.toList ?? "une autre liste"}` };
    default:
      return { subject: `Activité sur « ${card} »`, title: "Activité sur une carte", verb: `${who.split(" ")[0]} a modifié une carte` };
  }
}
