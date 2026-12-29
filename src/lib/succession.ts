import "server-only";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";

/**
 * Personne responsable obligatoire (audit du 28/12/2026) : une équipe, un canal privé ou un projet de tâches dont le
 * dernier responsable part, est supprimé ou désactivé, devenait ingérable, même pour un administrateur.
 * Le plus ancien membre actif prend le relais, avec une ligne dans le journal. Sans effet s'il reste un responsable actif.
 * Appelé après chaque départ, et chaque jour par la tâche planifiée (rattrape les cas déjà en base).
 */
export async function ensureResponsibles() {
  const active = { active: true, deletedAt: null };

  const teams = await db.team.findMany({
    where: { memberships: { none: { role: "OWNER", user: active }, some: { user: active } } },
    select: { id: true, name: true, memberships: { where: { user: active }, orderBy: { joinedAt: "asc" }, take: 1, select: { id: true, user: { select: { name: true } } } } },
  });
  for (const t of teams) {
    const heir = t.memberships[0];
    await db.membership.update({ where: { id: heir.id }, data: { role: "OWNER" } });
    await audit({ actorId: null, action: "succession", targetType: "team", targetId: t.id, targetName: t.name, after: heir.user.name });
  }

  const channels = await db.channel.findMany({
    where: { visibility: "private", channelMembers: { none: { role: "owner", user: active }, some: { user: active } } },
    select: { id: true, name: true, channelMembers: { where: { user: active }, orderBy: { addedAt: "asc" }, take: 1, select: { userId: true, user: { select: { name: true } } } } },
  });
  for (const c of channels) {
    const heir = c.channelMembers[0];
    await db.channelMember.update({ where: { channelId_userId: { channelId: c.id, userId: heir.userId } }, data: { role: "owner" } });
    await audit({ actorId: null, action: "succession", targetType: "channel", targetId: c.id, targetName: c.name, after: heir.user.name });
  }

  const projects = await db.taskProject.findMany({
    where: { ownerId: null, managers: { none: { user: active } } },
    select: { id: true, name: true, boards: { select: { members: { where: { user: active }, select: { userId: true, role: true } } } } },
  });
  for (const p of projects) {
    const members = p.boards.flatMap((b) => b.members);
    // À défaut de membre actif, un administrateur : le projet serait sinon invisible de tous.
    const heir = members.find((m) => m.role === "EDITOR")?.userId ?? members[0]?.userId ?? (await db.user.findFirst({ where: { role: "ADMIN", ...active }, orderBy: { createdAt: "asc" }, select: { id: true } }))?.id;
    if (!heir) continue;
    const who = await db.user.findUnique({ where: { id: heir }, select: { name: true } });
    await db.taskProjectManager.upsert({ where: { projectId_userId: { projectId: p.id, userId: heir } }, create: { projectId: p.id, userId: heir }, update: {} });
    await audit({ actorId: null, action: "succession", targetType: "project", targetId: p.id, targetName: p.name, after: who?.name });
  }
  return teams.length + channels.length + projects.length;
}
