"use server";

import { db } from "@/lib/db";
import { requireMember, requireUser } from "@/lib/session";
import { assertConversationWritable, conversationTitle, requireChatMessageAccess, requireConversationMember } from "@/lib/chat";
import { notifyChannelMessage, notifyChatMessage } from "@/lib/notify";
import { prepareContent } from "@/lib/rich";
import { assertCanWrite } from "@/lib/channel-policy";
import { assertChannelAccess, channelVisibleWhere } from "@/lib/channel-access";
import { refreshUi } from "@/lib/refresh-ui";
import { indexLinks } from "@/lib/post-extras";
import { UserError } from "@/lib/user-error";
import { copyFiles } from "@/lib/file-copy";

export type ForwardTarget = { type: "channel" | "conversation" | "user"; id: string; label: string; hint?: string };
export type ForwardSource = { kind: "message" | "chat"; id: string };

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** Destinations possibles : canaux des équipes de la personne, ses conversations, ses collègues. */
export async function forwardTargets(): Promise<ForwardTarget[]> {
  const user = await requireUser();
  const [channels, convs, people] = await Promise.all([
    db.channel.findMany({
      where: { team: { memberships: { some: { userId: user.id } } }, ...channelVisibleWhere(user.id) },
      select: { id: true, name: true, isDefault: true, team: { select: { name: true } } },
      orderBy: [{ team: { name: "asc" } }, { name: "asc" }],
    }),
    db.conversation.findMany({
      where: { members: { some: { userId: user.id } } },
      include: { members: { include: { user: { select: { id: true, name: true, avatarColor: true } } } } },
      orderBy: { lastMessageAt: "desc" },
      take: 30,
    }),
    db.user.findMany({ where: { active: true, id: { not: user.id } }, select: { id: true, name: true, title: true }, orderBy: { name: "asc" } }),
  ]);
  return [
    ...convs.map((c) => ({ type: "conversation" as const, id: c.id, label: conversationTitle(c, user.id), hint: "Conversation" })),
    ...channels.map((c) => ({ type: "channel" as const, id: c.id, label: c.isDefault ? "Général" : c.name, hint: c.team.name })),
    ...people.map((p) => ({ type: "user" as const, id: p.id, label: p.name, hint: p.title ?? "Personne" })),
  ];
}

const FILES = { orderBy: { createdAt: "asc" }, select: { name: true, mimeType: true, size: true, storageKey: true } } as const;

/** Message d'origine, après vérification que la personne peut le lire. */
async function source(userId: string, s: ForwardSource) {
  if (s.kind === "message") {
    const m = await db.message.findFirst({
      where: { id: s.id, deletedAt: null },
      include: { files: FILES, author: { select: { name: true } }, channel: { select: { name: true, isDefault: true, visibility: true, teamId: true, team: { select: { name: true } } } } },
    });
    if (!m) throw new UserError("Ce message n’existe plus.");
    await requireMember(m.channel.teamId, userId);
    await assertChannelAccess(m.channelId, userId); // canal privé (lot C6) : ni lu ni transféré par un non-membre
    // Canal privé : son nom n'est pas donné à des personnes qui n'en sont pas membres (audit du 28/12/2026).
    const where = m.channel.visibility === "private" ? "un canal privé" : `${m.channel.team.name} › ${m.channel.isDefault ? "Général" : m.channel.name}`;
    return { author: m.author.name, where, subject: m.subject, html: m.html, body: m.body, at: m.createdAt, files: m.files, sourceChannelId: m.sourceChannelId ?? m.channelId };
  }
  const m = await db.chatMessage.findFirst({ where: { id: s.id, deletedAt: null }, include: { files: FILES, author: { select: { name: true } } } });
  if (!m) throw new UserError("Ce message n’existe plus.");
  await requireChatMessageAccess(m, userId);
  return { author: m.author.name, where: "Conversation", subject: null, html: m.html, body: m.body, at: m.createdAt, files: m.files, sourceChannelId: m.sourceChannelId };
}

const whenFr = (d: Date) => d.toLocaleString("fr-FR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Paris" }).replace(",", "");

/**
 * Transfère un message, ou jusqu'à 5 messages sélectionnés (un seul message regroupant les extraits cités,
 * dans l'ordre, avec auteur et date), vers un canal, une conversation ou une personne.
 */
export async function forwardMessage(srcs: ForwardSource | ForwardSource[], target: { type: ForwardTarget["type"]; id: string }, comment: string) {
  const user = await requireUser();
  const list = (Array.isArray(srcs) ? srcs : [srcs]).slice(0, 5);
  if (list.length === 0) throw new UserError("Aucun message sélectionné.");
  const many = list.length > 1;
  const all = await Promise.all(list.map((x) => source(user.id, x)));
  const s = all[0];
  const intro = comment.trim() ? comment.trim().split("\n").map((l) => `<p>${esc(l)}</p>`).join("") : "";
  const block = (m: (typeof all)[number]) => {
    const original = m.html ?? m.body.split("\n").map((l) => `<p>${esc(l)}</p>`).join("");
    const head = many ? `${esc(m.author)}</strong> · ${whenFr(m.at)}` : `Transféré · ${esc(m.author)}</strong> (${esc(m.where)})`;
    return `<blockquote><p><strong>${head}</p>${m.subject ? `<p><strong>${esc(m.subject)}</strong></p>` : ""}${original}</blockquote>`;
  };
  const content = prepareContent({
    html: `${intro}${many ? `<p><strong>Transféré · ${list.length} messages</strong> (${esc(s.where)})</p>` : ""}${all.map(block).join("")}`,
  });
  if ("error" in content) throw new UserError(content.error);
  const now = new Date();
  // Pièces jointes recopiées avec le message (audit du 28/12/2026) : elles étaient perdues sans le dire.
  const files = all.flatMap((m) => m.files);
  const sourceChannelId = all.find((m) => m.sourceChannelId)?.sourceChannelId ?? null;

  if (target.type === "channel") {
    const channel = await db.channel.findUnique({ where: { id: target.id } });
    if (!channel) throw new UserError("Ce canal n’existe plus.");
    await requireMember(channel.teamId, user.id);
    await assertChannelAccess(channel.id, user.id);
    await assertCanWrite(channel.id, user.id, false);
    const copied = await copyFiles(files, `${channel.teamId}/${channel.id}`);
    const created = await db.message.create({
      data: {
        channelId: channel.id,
        authorId: user.id,
        body: content.body,
        html: content.html,
        subject: !many && s.subject ? `Transféré : ${s.subject}`.slice(0, 200) : null,
        sourceChannelId,
        files: { create: copied.map((f) => ({ ...f, teamId: channel.teamId, channelId: channel.id, uploaderId: user.id })) },
      },
    });
    // Liens du message transféré dans l'onglet Fichiers › Liens (audit du 23/12/2026).
    await indexLinks(created);
    notifyChannelMessage(created.id);
  } else {
    let conversationId = target.id;
    if (target.type === "user") {
      const other = await db.user.findFirst({ where: { id: target.id, active: true } });
      if (!other) throw new UserError("Cette personne n’a plus accès à IsoTeams.");
      const key = [user.id, other.id].sort().join(":");
      const conv = await db.conversation.upsert({
        where: { directKey: key },
        update: {},
        create: { directKey: key, members: { create: [{ userId: user.id }, { userId: other.id }] } },
      });
      conversationId = conv.id;
    } else {
      await requireConversationMember(conversationId, user.id);
      await assertConversationWritable(conversationId);
    }
    const copied = await copyFiles(files, `conversations/${conversationId}`);
    // La conversation d'arrivée n'est pas affichée : ses messages non lus le restent (audit du 28/12/2026).
    const [created] = await db.$transaction([
      db.chatMessage.create({
        data: { conversationId, authorId: user.id, body: content.body, html: content.html, createdAt: now, sourceChannelId, files: { create: copied.map((f) => ({ ...f, conversationId, uploaderId: user.id })) } },
      }),
      db.conversation.update({ where: { id: conversationId }, data: { lastMessageAt: now } }),
    ]);
    notifyChatMessage(conversationId, user.id, created, false);
  }
  refreshUi();
}

/** « Marquer comme non lu » sur une publication ou réponse de canal : le canal repasse en gras à partir de ce message. */
export async function markChannelMessageUnread(messageId: string) {
  const user = await requireUser();
  const m = await db.message.findFirst({ where: { id: messageId }, select: { id: true, parentId: true, channelId: true, createdAt: true, authorId: true, channel: { select: { teamId: true } } } });
  if (!m) throw new UserError("Ce message n’existe plus.");
  await requireMember(m.channel.teamId, user.id);
  await assertChannelAccess(m.channelId, user.id);
  const lastReadAt = new Date(m.createdAt.getTime() - 1);
  await db.channelState.upsert({
    where: { userId_channelId: { userId: user.id, channelId: m.channelId } },
    // Ma propre publication : rien d'autrui à compter après elle, la marque garde le canal en gras (lot D2).
    create: { userId: user.id, channelId: m.channelId, lastReadAt, markedUnread: m.authorId === user.id },
    update: { lastReadAt, markedUnread: m.authorId === user.id },
  });
  // Activité : les notifications de ce message et des réponses suivantes du même fil redeviennent non lues
  // (publication, réponse ou mention : clés « p- », « r- », « m- » de lib/activity.ts).
  const rootId = m.parentId ?? m.id;
  const later = await db.message.findMany({
    where: { OR: [{ id: rootId }, { parentId: rootId }], createdAt: { gte: m.createdAt }, authorId: { not: user.id } },
    select: { id: true },
    orderBy: { createdAt: "asc" },
    take: 100,
  });
  const keys = later.flatMap((x) => [`p-${x.id}`, `r-${x.id}`, `m-${x.id}`]);
  if (keys.length) {
    await db.$transaction([
      db.activityState.updateMany({ where: { userId: user.id, key: { in: keys } }, data: { read: false } }),
      db.activityState.createMany({ data: keys.map((key) => ({ userId: user.id, key, read: false })), skipDuplicates: true }),
    ]);
  }
  refreshUi();
}
