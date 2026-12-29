import "server-only";
import { after } from "next/server";
import { db } from "@/lib/db";
import { mentionAudience } from "@/lib/channel-access-rules";
import { privateMemberIds } from "@/lib/channel-access";
import { enqueue, processOutbox, type QueuedMail } from "@/lib/mail/outbox";
import { renderMail, type MailContent } from "@/lib/mail/template";
import { plainText } from "@/lib/emojis";
import { ownText } from "@/lib/own-text";
import { getPolicies, wants } from "@/lib/mail/policy";
import { getDevicePolicies, wantsDevice } from "@/lib/device-policy";
import type { PushNote } from "@/lib/push";

/** Un message de conversation privée ne génère qu'un e-mail par destinataire et par conversation toutes les 30 minutes. */
const CHAT_THROTTLE_MS = 30 * 60_000;

type Recipient = { id: string; email: string; active: boolean };

/** `sourceId` : message d'origine, relu avant l'envoi (supprimé ou déjà lu : l'e-mail ne part pas). */
function mail(r: Recipient, kind: string, subject: string, content: MailContent, dedupeKey?: string, sourceId?: string): QueuedMail {
  return { userId: r.id, to: r.email, subject, kind, dedupeKey, sourceId, href: content.href, ...renderMail(content) };
}

/**
 * Un événement à signaler : e-mail et notification système, selon les mêmes préférences par type (wants).
 * Exception : un message privé déclenche toujours une notification système (l'e-mail reste limité à un toutes les 30 min).
 * sendPush filtre ensuite l'appareil (canaux, période de tranquillité, Ne pas déranger).
 */
type Note = { mail?: QueuedMail; push?: PushNote };

/** Notification système tirée du contenu de l'e-mail : même titre, extrait du message, même lien. */
function push(r: Recipient, content: MailContent, tag?: string, read?: PushNote["read"], sourceId?: string): PushNote {
  return { userId: r.id, title: content.title, body: content.quote ?? content.intro ?? "", url: content.href ?? "/activite", tag, read, sourceId };
}

/** Information importante hors message (publication programmée perdue, ajout à un groupe) : toujours envoyée. */
export function notifyInfo(userIds: string[], content: MailContent) {
  if (userIds.length === 0) return;
  schedule(async () => {
    const users = await db.user.findMany({ where: { id: { in: userIds }, active: true } });
    return users.map((u): Note => ({ mail: mail(u, "team", content.title, content), push: push(u, content) }));
  });
}

/** Ajout à une conversation de groupe (audit du 28/12/2026 : la personne n'en savait rien). */
export function notifyGroupAdded(userIds: string[], conversationId: string, byUserId: string) {
  if (userIds.length === 0) return;
  schedule(async () => {
    const [conv, by, users, policies] = await Promise.all([
      db.conversation.findUnique({ where: { id: conversationId }, select: { title: true } }),
      db.user.findUnique({ where: { id: byUserId }, select: { name: true } }),
      db.user.findMany({ where: { id: { in: userIds.filter((id) => id !== byUserId) }, active: true } }),
      getPolicies(),
    ]);
    if (!conv) return [];
    const content = {
      title: `${by?.name ?? "Quelqu’un"} vous a ajouté à ${conv.title ? `« ${conv.title} »` : "une conversation de groupe"}`,
      intro: "Vous pouvez y lire et écrire dès maintenant.",
      cta: "Ouvrir la conversation",
      href: `/conversations/${conversationId}`,
    };
    return users.map((u): Note => ({ mail: wants(u, "chat", policies) ? mail(u, "team", content.title, content) : undefined, push: push(u, content, `conv-${conversationId}`) }));
  });
}

/**
 * Programme l'envoi après la réponse HTTP. L'e-mail est d'abord écrit dans la file (EmailOutbox) ;
 * si l'envoi échoue ou que le serveur s'arrête, le prochain passage du processeur le reprend.
 * Les notifications système partent juste après (sans file : un push manqué n'est pas rejoué).
 */
function schedule(work: () => Promise<Note[]>) {
  after(async () => {
    try {
      const notes = await work();
      const pushes = notes.flatMap((n) => (n.push ? [n.push] : []));
      // E-mails mis en file d'abord : un service de notifications muet ne les fait plus perdre (audit du 28/12/2026).
      await enqueue(notes.flatMap((n) => (n.mail ? [n.mail] : [])));
      if (pushes.length) {
        // Import différé : push → badge → activity → notify formerait un cycle au chargement.
        const { sendPush } = await import("@/lib/push");
        await sendPush(pushes).catch((err) => console.error("[push]", err));
      }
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

/**
 * Nouvelle publication ou réponse dans un canal : mentions et réponses à « mes » conversations.
 * before : message modifié, seules les personnes nouvellement mentionnées sont prévenues.
 */
export function notifyChannelMessage(messageId: string, before?: { body: string; html: string | null }) {
  schedule(async () => {
    const msg = await db.message.findUnique({
      where: { id: messageId },
      include: {
        author: true,
        channel: { include: { team: { include: { memberships: { include: { user: true } } } } } },
        parent: { include: { replies: { select: { authorId: true, body: true } } } },
      },
    });
    if (!msg || msg.deletedAt) return [];
    const { channel, author } = msg;
    const team = channel.team;
    // Canal privé (lot C6) : seuls ses membres sont notifiés (mentions nominatives, @canal, @équipe, groupes, réponses).
    const privateIds = await privateMemberIds(channel);
    const members = mentionAudience(channel, team.memberships.map((m) => m.user).filter((u) => u.active && u.id !== author.id), privateIds ?? new Set());
    const rootId = msg.parentId ?? msg.id;
    const href = `/t/${team.slug}/${channel.slug}/fil/${rootId}`;
    const where = `${team.name} › ${channel.name}`;
    const out: Note[] = [];
    const done = new Set<string>();
    const policies = await getPolicies();
    // Copie d'une publication dans plusieurs canaux (audit du 23/12/2026) : une personne qui voit déjà l'original
    // ou une copie précédente n'est pas notifiée une seconde fois.
    if (!msg.parentId && msg.crossPostId && msg.crossPostId !== msg.id) {
      const earlier = await db.message.findMany({
        where: { crossPostId: msg.crossPostId, id: { not: msg.id }, OR: [{ id: msg.crossPostId }, { createdAt: { lt: msg.createdAt } }] },
        select: { channel: { select: { id: true, visibility: true, team: { select: { memberships: { select: { userId: true } } } } } } },
      });
      for (const e of earlier) {
        const priv = await privateMemberIds(e.channel);
        for (const m of e.channel.team.memberships) if (!priv || priv.has(m.userId)) done.add(m.userId);
      }
    }

    // Mentions nominatives, puis @canal / @équipe (tous les membres) et groupes de l'administrateur.
    // Canal « Désactivé » (notifications à 3 niveaux) : ni mentions collectives ni réponses, les mentions personnelles restent.
    const off = new Set((await db.channelState.findMany({ where: { channelId: channel.id, notifLevel: "off" }, select: { userId: true } })).map((r) => r.userId));
    // Sans les passages cités : répondre à un message qui contenait @canal ne prévient pas de nouveau tout le monde.
    const written = ownText(msg);
    const mentioned = new Map(findMentions(written, members).map((u) => [u.id, u]));
    const groups = await db.mentionGroup.findMany({ select: { handle: true, members: { select: { userId: true } } } });
    const hits = findGroupMentions(written, [...TEAM_HANDLES, ...groups.map((g) => g.handle)]);
    const everyone = TEAM_HANDLES.some((h) => hits.has(h));
    const groupIds = new Set(groups.filter((g) => hits.has(g.handle)).flatMap((g) => g.members.map((x) => x.userId)));
    for (const u of members) if ((everyone || groupIds.has(u.id)) && !off.has(u.id)) mentioned.set(u.id, u);
    if (before) {
      const old = ownText(before);
      for (const u of findMentions(old, members)) done.add(u.id);
      const oldHits = findGroupMentions(old, [...TEAM_HANDLES, ...groups.map((g) => g.handle)]);
      if (TEAM_HANDLES.some((h) => oldHits.has(h))) for (const u of members) done.add(u.id);
      for (const g of groups) if (oldHits.has(g.handle)) for (const x of g.members) done.add(x.userId);
    }

    for (const u of mentioned.values()) {
      if (done.has(u.id)) continue;
      done.add(u.id);
      const content = {
        title: `${tag(msg.important)}${author.name} vous a mentionné`,
        intro: `Dans ${where}${msg.headline || msg.subject ? `, « ${msg.headline ?? msg.subject} »` : ""} :`,
        quote: plainText(msg.body),
        cta: "Ouvrir la conversation",
        href,
      };
      out.push({
        // Annonce : l'objet de l'e-mail reprend son titre.
        mail: wants(u, "mention", policies)
          ? mail(u, "mention", msg.headline ? `${tag(msg.important)}Annonce de ${author.name} : ${msg.headline}` : `${tag(msg.important)}${author.name} vous a mentionné dans ${channel.name}`, { ...content, title: msg.headline ?? `${author.name} vous a mentionné` }, messageId, messageId)
          : undefined,
        push: wants(u, "mention", policies) ? push(u, { ...content, intro: where }, `fil-${rootId}`, { type: "channel", id: channel.id }, messageId) : undefined,
      });
    }

    if (msg.parent && !before) {
      // Suivi automatique (lot D4) : fil démarré, fil auquel j'ai répondu, fil où l'on m'a mentionné ; chaque cas se désactive dans Mon compte.
      const repliers = new Set(msg.parent.replies.map((r) => r.authorId));
      const threadText = [msg.parent.body, ...msg.parent.replies.map((r) => r.body)].join("\n");
      const mentionedInThread = new Set(findMentions(threadText, members).map((u) => u.id));
      const involved = new Set(
        members
          .filter((u) => (u.followStarted && u.id === msg.parent!.authorId) || (u.followReplied && repliers.has(u.id)) || (u.followMentioned && mentionedInThread.has(u.id)))
          .map((u) => u.id),
      );
      // « Suivre la conversation » demandé explicitement (lot F), même sans avoir publié ni répondu.
      for (const f of await db.threadFollow.findMany({ where: { messageId: msg.parent.id }, select: { userId: true } })) involved.add(f.userId);
      // Canal « Désactivé » ou « Ne plus suivre la conversation » : pas de notification de réponse (les mentions restent).
      const mutedThread = await db.threadMute.findMany({ where: { messageId: msg.parent.id }, select: { userId: true } });
      const silent = new Set([...off, ...mutedThread.map((r) => r.userId)]);
      for (const u of members) {
        if (done.has(u.id) || !involved.has(u.id) || silent.has(u.id)) continue;
        const own = u.id === msg.parent.authorId;
        const content = {
          title: `Nouvelle réponse de ${author.name}`,
          intro: `${own ? "À votre publication" : repliers.has(u.id) ? "Dans une conversation à laquelle vous avez participé" : "Dans une conversation que vous suivez"}${msg.parent.subject ? ` « ${msg.parent.subject} »` : ""}, ${where} :`,
          quote: plainText(msg.body),
          cta: "Voir la réponse",
          href,
        };
        out.push({
          mail: wants(u, "reply", policies) ? mail(u, "reply", `${tag(msg.important)}${author.name} a répondu ${own ? "à votre publication" : "à une conversation suivie"}`, content, messageId, messageId) : undefined,
          push: wants(u, "reply", policies) ? push(u, { ...content, title: `${tag(msg.important)}${content.title}` }, `fil-${rootId}`, { type: "channel", id: channel.id }, messageId) : undefined,
        });
      }
    }
    return out;
  });
}

/** Message privé (conversation) : un e-mail au plus toutes les 30 minutes par conversation. */
export function notifyChatMessage(conversationId: string, authorId: string, message: { id: string; body: string }, important = false) {
  const { id: messageId, body } = message;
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
    const out: Note[] = [];
    const policies = await getPolicies();
    for (const { user: u, mutedAt } of conv.members) {
      if (u.id === authorId || !u.active || mutedAt) continue;
      const label = conv.isGroup ? (conv.title ?? "une conversation de groupe") : null;
      const content = {
        title: label ? `${author.name} a écrit dans ${label}` : `${author.name} vous a écrit`,
        intro: "Message reçu dans IsoTeams :",
        quote: plainText(body),
        cta: "Répondre",
        href: `/conversations/${conversationId}`,
      };
      // E-mail : un au plus toutes les 30 min par conversation, sauf message Important. Notification système : à chaque message.
      const mailIt = wants(u, "chat", policies) && (important || !recentlyMailed.has(u.id));
      out.push({
        mail: mailIt ? mail(u, "chat", tag(important) + (label ? `Nouveau message dans ${label}` : `Nouveau message de ${author.name}`), content, conversationId, messageId) : undefined,
        push: push(u, { ...content, title: tag(important) + content.title }, `conv-${conversationId}`, { type: "conversation", id: conversationId }, messageId),
      });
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
      .filter((u) => u.id !== byUserId)
      .map((u): Note => {
        const content = {
          title: `Bienvenue dans ${team.name}`,
          intro: `${by?.name ?? "Un administrateur"} vous a ajouté à l’équipe ${team.name}.`,
          cta: "Ouvrir l’équipe",
          href: `/t/${team.slug}`,
        };
        return {
          mail: wants(u, "teamAdded", policies) ? mail(u, "team", `Vous avez été ajouté à l’équipe ${team.name}`, content, teamId) : undefined,
          push: wants(u, "teamAdded", policies) ? push(u, content, `team-${teamId}`) : undefined,
        };
      });
  });
}

/** Publication « À lire et confirmer » ou son rappel : e-mail et notification système (audit du 28/12/2026). */
export async function ackNotes(userIds: string[], content: MailContent, postId: string): Promise<{ mails: QueuedMail[]; pushes: PushNote[] }> {
  const [users, policies] = await Promise.all([db.user.findMany({ where: { id: { in: userIds }, active: true } }), getPolicies()]);
  return {
    mails: users.filter((u) => wants(u, "mention", policies)).map((u) => mail(u, "ack", content.title, content, postId, postId)),
    pushes: users.map((u) => push(u, content, `fil-${postId}`, undefined, postId)),
  };
}

/** Notifications de tâches déjà enregistrées (TaskNotification) : un e-mail par notification, selon les préférences. */
export function mailTaskNotifications(ids: string[]) {
  if (ids.length === 0) return;
  schedule(async () => {
    const [policies, devices, rows] = await Promise.all([
      getPolicies(),
      getDevicePolicies(),
      db.taskNotification.findMany({
        where: { id: { in: ids } },
        include: { user: true, creator: true, comment: true, card: { include: { list: true, board: { include: { project: true } } } } },
      }),
    ]);
    return rows
      .filter((n) => n.user.active)
      .map((n): Note => {
        const who = n.creator?.name ?? "Quelqu’un";
        const where = `${n.card.board.project.ownerId ? "Mes tâches" : n.card.board.project.name} › ${n.card.board.name} › ${n.card.list.name}`;
        const href = `/taches/b/${n.card.boardId}?carte=${n.cardId}`;
        const d = (n.data ?? {}) as { toList?: string; fromList?: string; item?: string; due?: string };
        const t = taskNotificationText(n.type, who, n.card.name, d);
        const content = {
          title: t.title,
          intro: `${where} :`,
          quote: n.comment ? plainText(n.comment.text) : n.card.name,
          cta: "Ouvrir la carte",
          href,
        };
        return {
          mail: wants(n.user, "task", policies) ? mail(n.user, "task", t.subject, content, n.id) : undefined,
          // Aperçu masqué par la personne : pas de nom de carte dans le titre non plus.
          push: wants(n.user, "task", policies) ? push(n.user, { ...content, title: wantsDevice(n.user, "preview", devices) ? t.subject : t.title }, `carte-${n.cardId}`) : undefined,
        };
      });
  });
}

export function taskNotificationText(type: string, who: string, card: string, d: { toList?: string; fromList?: string; item?: string; due?: string }) {
  const due = d.due ? new Date(d.due).toLocaleString("fr-FR", { weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Paris" }) : null;
  switch (type) {
    case "mention":
      return { subject: `${who} vous a mentionné sur « ${card} »`, title: `${who} vous a mentionné dans un commentaire`, verb: `${who.split(" ")[0]} vous a mentionné` };
    case "comment":
      return { subject: `${who} a commenté « ${card} »`, title: `Nouveau commentaire de ${who}`, verb: `${who.split(" ")[0]} a commenté une carte` };
    case "addMember":
      return { subject: `${who} vous a affecté à « ${card} »`, title: `${who} vous a affecté à une carte`, verb: `${who.split(" ")[0]} vous a affecté à une carte` };
    case "assignItem":
      return { subject: `${who} vous a attribué « ${d.item ?? "un élément"} » sur « ${card} »`, title: `${who} vous a attribué un élément de checklist`, verb: `${who.split(" ")[0]} vous a attribué « ${d.item ?? "un élément"} »` };
    case "dueSoon":
      return { subject: `Échéance proche : « ${card} »${due ? `, ${due}` : ""}`, title: due ? `Une carte arrive à échéance ${due}` : "Une carte arrive à échéance", verb: due ? `Échéance ${due}` : "Échéance proche" };
    case "moveCard":
      return { subject: `${who} a déplacé « ${card} » vers ${d.toList ?? "une autre liste"}`, title: `Carte déplacée vers ${d.toList ?? "une autre liste"}`, verb: `${who.split(" ")[0]} a déplacé une carte vers ${d.toList ?? "une autre liste"}` };
    default:
      return { subject: `Activité sur « ${card} »`, title: "Activité sur une carte", verb: `${who.split(" ")[0]} a modifié une carte` };
  }
}
