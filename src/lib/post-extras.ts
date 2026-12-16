import "server-only";
import { db } from "@/lib/db";
import { BANNER_COLORS } from "@/lib/announce";
import { canWrite } from "@/lib/channel-policy";
import { notifyChannelMessage } from "@/lib/notify";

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

const URL_RE = /https?:\/\/[^\s<>"')\]]+/gi;

/**
 * Index des liens d'un message (onglet Fichiers › Liens) : adresses du texte et des liens HTML, avec le texte du lien
 * comme titre s'il diffère de l'adresse. Les GIF (images) ne sont pas des liens partagés.
 */
export function extractLinks(html: string | null, body: string) {
  const out = new Map<string, string | null>();
  if (html) {
    for (const m of html.matchAll(/<a [^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi)) {
      const url = m[1].replace(/&amp;/g, "&");
      if (!/^https?:/i.test(url)) continue;
      const text = m[2].replace(/<[^>]+>/g, "").trim();
      out.set(url, text && text !== url ? text.slice(0, 200) : null);
    }
  }
  for (const l of body.split("\n")) {
    if (/^https?:\/\/\S+\.(gif|webp)(\?\S*)?$/i.test(l.trim()) || /klipy/i.test(l)) continue;
    for (const m of l.matchAll(URL_RE)) if (!out.has(m[0])) out.set(m[0].replace(/[.,;:!?]+$/, ""), null);
  }
  return [...out].slice(0, 50).map(([url, title]) => ({ url: url.slice(0, 2000), title }));
}

/** Met à jour l'index des liens d'un message (création ou modification). */
export async function indexLinks(m: { id: string; channelId: string; html: string | null; body: string; createdAt: Date }) {
  const links = extractLinks(m.html, m.body).filter((l) => !/klipy\.com|static\.klipy/i.test(l.url));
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
  original: { id: string; channelId: string; body: string; html: string | null; subject: string | null; important: boolean; kind: string; headline: string | null; subheadline: string | null; bannerColor: string | null },
  channelIds: string[],
  userId: string,
) {
  const ids = [...new Set(channelIds)].filter((id) => id !== original.channelId).slice(0, 10);
  if (!ids.length) return 0;
  const channels = await db.channel.findMany({
    where: { id: { in: ids }, team: { memberships: { some: { userId } } } },
    select: { id: true, postPolicy: true, replyPolicy: true, team: { select: { memberships: { where: { userId }, select: { role: true } } } } },
  });
  const allowed = channels.filter((c) => canWrite(c, c.team.memberships[0]?.role, false));
  if (!allowed.length) return 0;
  await db.message.update({ where: { id: original.id }, data: { crossPostId: original.id } });
  for (const c of allowed) {
    const copy = await db.message.create({
      data: {
        channelId: c.id,
        authorId: userId,
        body: original.body,
        html: original.html,
        subject: original.subject,
        important: original.important,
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
  }
  return allowed.length;
}
