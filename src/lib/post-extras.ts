import "server-only";
import { db } from "@/lib/db";
import { BANNER_COLORS } from "@/lib/announce";
import { canWrite } from "@/lib/channel-policy";
import { channelVisibleWhere } from "@/lib/channel-access-rules";
import { notifyChannelMessage } from "@/lib/notify";
import { extractLinks } from "@/lib/links";
import { copyFiles } from "@/lib/file-copy";
import { notifyAckRequest } from "@/lib/ack-notify";

/** Champs d'annonce d'une nouvelle publication (lot C3) : titre obligatoire, sous-titre, couleur ou image du canal. */
export async function announcementData(form: FormData, channelId: string, userId: string) {
  if (form.get("kind") !== "announcement") return { kind: "post" as const };
  const headline = String(form.get("headline") ?? "").trim().slice(0, 120);
  if (!headline) return { error: "Donnez un titre à l’annonce." };
  const subheadline = String(form.get("subheadline") ?? "").trim().slice(0, 200) || null;
  const color = String(form.get("bannerColor") ?? "");
  const fileId = String(form.get("bannerFileId") ?? "") || null;
  let bannerFileId: string | null = null;
  if (fileId) {
    const f = await db.file.findFirst({ where: { id: fileId, channelId, uploaderId: userId, mimeType: { startsWith: "image/" } }, select: { id: true } });
    if (!f) return { error: "L’image du bandeau est introuvable." };
    bannerFileId = f.id;
  }
  return { kind: "announcement" as const, headline, subheadline, bannerColor: BANNER_COLORS.some((c) => c.id === color) ? color : "navy", bannerFileId };
}

/** Met à jour l'index des liens d'un message (création ou modification). */
export async function indexLinks(m: { id: string; channelId: string; html: string | null; body: string; createdAt: Date }) {
  const links = extractLinks(m.html, m.body);
  await db.$transaction([
    db.messageLink.deleteMany({ where: { messageId: m.id } }),
    ...(links.length ? [db.messageLink.createMany({ data: links.map((l) => ({ messageId: m.id, channelId: m.channelId, url: l.url, title: l.title, createdAt: m.createdAt })) })] : []),
  ]);
}

/**
 * Publication dans plusieurs canaux : une copie par canal choisi (réponses séparées), reliées par crossPostId.
 * Seuls les canaux où la personne peut publier sont retenus (équipes dont elle est membre, canal non modéré ou propriétaire).
 */
export async function createCrossPosts(
  original: { id: string; channelId: string; body: string; html: string | null; subject: string | null; important: boolean; ackRequired: boolean; kind: string; headline: string | null; subheadline: string | null; bannerColor: string | null },
  channelIds: string[],
  userId: string,
) {
  const ids = [...new Set(channelIds)].filter((id) => id !== original.channelId).slice(0, 10);
  if (!ids.length) return 0;
  const channels = await db.channel.findMany({
    where: { id: { in: ids }, team: { memberships: { some: { userId } } }, ...channelVisibleWhere(userId) },
    select: { id: true, teamId: true, postPolicy: true, replyPolicy: true, team: { select: { memberships: { where: { userId }, select: { role: true } } } } },
  });
  const allowed = channels.filter((c) => canWrite(c, c.team.memberships[0]?.role, false));
  if (!allowed.length) return 0;
  await db.message.update({ where: { id: original.id }, data: { crossPostId: original.id } });
  // Pièces jointes recopiées dans chaque canal (audit du 28/12/2026) : les droits de lecture diffèrent d'un canal à l'autre.
  const files = await db.file.findMany({ where: { messageId: original.id }, orderBy: { createdAt: "asc" }, select: { name: true, mimeType: true, size: true, storageKey: true } });
  for (const c of allowed) {
    const copied = await copyFiles(files, `${c.teamId}/${c.id}`);
    const copy = await db.message.create({
      data: {
        channelId: c.id,
        authorId: userId,
        body: original.body,
        html: original.html,
        subject: original.subject,
        important: original.important,
        ackRequired: original.ackRequired,
        files: { create: copied.map((f) => ({ ...f, teamId: c.teamId, channelId: c.id, uploaderId: userId })) },
        kind: original.kind,
        headline: original.headline,
        subheadline: original.subheadline,
        // L'image du bandeau appartient au canal d'origine : la copie garde la couleur.
        bannerColor: original.bannerColor,
        crossPostId: original.id,
      },
    });
    await indexLinks(copy);
    notifyChannelMessage(copy.id);
    if (copy.ackRequired) notifyAckRequest(copy.id);
  }
  return allowed.length;
}
