"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { refreshUi } from "@/lib/refresh-ui";
import { UserError } from "@/lib/user-error";
import { channelVisibleWhere } from "@/lib/channel-access-rules";

const MAX_SECTIONS = 20;
const cleanName = (name: string) => name.replace(/\s+/g, " ").trim().slice(0, 40);
const refresh = () => revalidatePath("/conversations", "layout");

/** Nouvelle section personnelle, en bas des sections existantes. */
export async function createSection(name: string) {
  const user = await requireUser();
  const n = cleanName(name);
  if (!n) return { error: "Donnez un nom à la section." };
  const count = await db.conversationSection.count({ where: { userId: user.id } });
  if (count >= MAX_SECTIONS) return { error: `${MAX_SECTIONS} sections au plus.` };
  const last = await db.conversationSection.findFirst({ where: { userId: user.id }, orderBy: { position: "desc" }, select: { position: true } });
  const s = await db.conversationSection.create({ data: { userId: user.id, name: n, position: (last?.position ?? -1) + 1 } });
  refresh();
  return { id: s.id };
}

export async function renameSection(id: string, name: string) {
  const user = await requireUser();
  const n = cleanName(name);
  if (!n) return { error: "Donnez un nom à la section." };
  const r = await db.conversationSection.updateMany({ where: { id, userId: user.id }, data: { name: n } });
  if (r.count === 0) return { error: "Section introuvable." };
  refresh();
  return {};
}

/** Monte ou descend une section d'un cran (échange avec sa voisine). */
export async function moveSection(id: string, dir: "up" | "down") {
  const user = await requireUser();
  const all = await db.conversationSection.findMany({ where: { userId: user.id }, orderBy: [{ position: "asc" }, { createdAt: "asc" }], select: { id: true } });
  const i = all.findIndex((s) => s.id === id);
  const j = dir === "up" ? i - 1 : i + 1;
  if (i < 0 || j < 0 || j >= all.length) return;
  [all[i], all[j]] = [all[j], all[i]];
  await db.$transaction(all.map((s, k) => db.conversationSection.update({ where: { id: s.id }, data: { position: k } })));
  refresh();
}

/** Supprime la section : ses conversations reviennent dans la liste générale. */
export async function deleteSection(id: string) {
  const user = await requireUser();
  await db.conversationSection.deleteMany({ where: { id, userId: user.id } });
  refresh();
}

/** Range une conversation dans une de mes sections (null : liste générale). */
export async function moveConversationToSection(conversationId: string, sectionId: string | null) {
  const user = await requireUser();
  if (sectionId) {
    const ok = await db.conversationSection.count({ where: { id: sectionId, userId: user.id } });
    if (!ok) throw new UserError("Section introuvable.");
  }
  const r = await db.conversationMember.updateMany({ where: { conversationId, userId: user.id }, data: { sectionId } });
  if (r.count === 0) throw new UserError("Conversation introuvable.");
  refresh();
}

/** Réglages personnels de la liste des conversations. */
export async function setListPref(field: "listMutedSection" | "listPreview" | "channelOldestFirst", value: boolean) {
  const user = await requireUser();
  if (!["listMutedSection", "listPreview", "channelOldestFirst"].includes(field)) return;
  await db.user.update({ where: { id: user.id }, data: { [field]: value } });
  refreshUi();
}

/** Range une équipe dans « Équipes masquées » (ou l'en sort). Les mentions continuent de notifier. */
export async function setTeamHidden(teamId: string, hidden: boolean) {
  const user = await requireUser();
  const r = await db.membership.updateMany({ where: { teamId, userId: user.id }, data: { hidden } });
  if (r.count === 0) throw new UserError("Équipe introuvable.");
  refreshUi();
}

/** Noms des destinations des brouillons de cet appareil, en ne gardant que celles auxquelles j'ai encore accès. */
export async function draftTargets(targets: string[]) {
  const user = await requireUser();
  const list = targets.slice(0, 200);
  const ids = (p: string) => list.filter((t) => t.startsWith(p)).map((t) => t.slice(p.length));
  const [convs, channels, roots] = await Promise.all([
    db.conversation.findMany({
      where: { id: { in: ids("c:") }, members: { some: { userId: user.id } } },
      select: { id: true, title: true, isGroup: true, members: { select: { user: { select: { id: true, name: true } } } } },
    }),
    db.channel.findMany({
      where: { id: { in: ids("ch:") }, team: { memberships: { some: { userId: user.id } } }, ...channelVisibleWhere(user.id) },
      select: { id: true, name: true, slug: true, isDefault: true, team: { select: { name: true, slug: true } } },
    }),
    db.message.findMany({
      where: { id: { in: ids("r:") }, deletedAt: null, channel: { team: { memberships: { some: { userId: user.id } } }, ...channelVisibleWhere(user.id) } },
      select: { id: true, subject: true, body: true, author: { select: { name: true } }, channel: { select: { name: true, slug: true, isDefault: true, team: { select: { name: true, slug: true } } } } },
    }),
  ]);
  const out: Record<string, { label: string; place: string; href: string }> = {};
  for (const c of convs) {
    const others = c.members.map((m) => m.user).filter((u) => u.id !== user.id);
    const label = c.title || (others.length ? (c.isGroup ? others.map((u) => u.name.split(" ")[0]).join(", ") : others[0].name) : `${user.name} (vous)`);
    out[`c:${c.id}`] = { label, place: c.isGroup ? "Conversation de groupe" : "Conversation", href: `/conversations/${c.id}` };
  }
  for (const ch of channels) {
    const name = ch.isDefault ? "Général" : ch.name;
    out[`ch:${ch.id}`] = { label: `Nouvelle publication dans ${name}`, place: ch.team.name, href: `/t/${ch.team.slug}/${ch.slug}` };
  }
  for (const m of roots) {
    const name = m.channel.isDefault ? "Général" : m.channel.name;
    const what = m.subject || m.body.replace(/\s+/g, " ").slice(0, 60);
    out[`r:${m.id}`] = { label: `Réponse à ${m.author.name} : ${what}`, place: `${m.channel.team.name} › ${name}`, href: `/t/${m.channel.team.slug}/${m.channel.slug}/fil/${m.id}` };
  }
  return out;
}

/** Ouverture d'une conversation et suivi automatique des fils (lot D4). */
export async function setOpenFollowPrefs(p: { openAt?: "lastRead" | "latest"; followStarted?: boolean; followReplied?: boolean; followMentioned?: boolean }) {
  const user = await requireUser();
  const data: Record<string, unknown> = {};
  if (p.openAt === "lastRead" || p.openAt === "latest") data.openAt = p.openAt;
  for (const k of ["followStarted", "followReplied", "followMentioned"] as const) if (typeof p[k] === "boolean") data[k] = p[k];
  await db.user.update({ where: { id: user.id }, data });
  revalidatePath("/compte");
}
