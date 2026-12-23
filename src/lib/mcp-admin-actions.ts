"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { requireAdmin } from "@/lib/session";
import { getMcpSettings, revokeAllMcp, revokeGrant } from "@/lib/mcp/core";
import { UserError } from "@/lib/user-error";

/**
 * Lot E1 : administration des agents IA (MCP). Seul un administrateur ouvre l'accès, personne par personne.
 * Toutes les actions sont tracées dans le journal d'audit (familles mcp.*).
 */

const done = () => {
  revalidatePath("/admin/agents", "layout");
  revalidatePath("/compte");
};

export async function mcpSetEnabled(on: boolean) {
  const admin = await requireAdmin();
  const before = await getMcpSettings();
  await db.mcpSettings.upsert({ where: { id: 1 }, create: { id: 1, enabled: on }, update: { enabled: on } });
  if (before.enabled !== on) await audit({ actorId: admin.id, action: "mcp.enable", targetType: "mcp", before: { activé: before.enabled }, after: { activé: on } });
  done();
}

export async function mcpGrant(userId: string) {
  const admin = await requireAdmin();
  const target = await db.user.findUnique({ where: { id: userId } });
  if (!target || !target.active || target.deletedAt) throw new UserError("Ce compte n’est pas actif.");
  const now = new Date();
  // Nouvel accès : droits d'écriture coupés, choix des conversations à refaire par la personne.
  await db.mcpAccess.upsert({
    where: { userId },
    create: { userId, grantedById: admin.id, grantedAt: now },
    update: { revokedAt: null, grantedById: admin.id, grantedAt: now, canPropose: false, canManageTasks: false, warningAcceptedAt: null, visibility: "none", selectedConversationIds: [], selectedChannelIds: [] },
  });
  await audit({ actorId: admin.id, action: "mcp.grant", targetType: "user", targetId: userId, targetName: target.name });
  done();
}

export async function mcpRevoke(userId: string) {
  const admin = await requireAdmin();
  const access = await db.mcpAccess.findUnique({ where: { userId }, include: { user: { select: { name: true } } } });
  if (!access || access.revokedAt) return;
  await db.mcpAccess.update({ where: { userId }, data: { revokedAt: new Date(), canPropose: false, canManageTasks: false } });
  await revokeAllMcp(userId);
  await audit({ actorId: admin.id, action: "mcp.revoke", targetType: "user", targetId: userId, targetName: access.user.name });
  done();
}

export async function mcpSetRights(userId: string, rights: { canPropose?: boolean; canManageTasks?: boolean }) {
  const admin = await requireAdmin();
  const access = await db.mcpAccess.findUnique({ where: { userId }, include: { user: { select: { name: true } } } });
  if (!access || access.revokedAt) throw new UserError("Autorisez d’abord cette personne.");
  const data: { canPropose?: boolean; canManageTasks?: boolean } = {};
  if (rights.canPropose !== undefined) data.canPropose = Boolean(rights.canPropose);
  if (rights.canManageTasks !== undefined) data.canManageTasks = Boolean(rights.canManageTasks);
  await db.mcpAccess.update({ where: { userId }, data });
  await audit({
    actorId: admin.id,
    action: "mcp.rights",
    targetType: "user",
    targetId: userId,
    targetName: access.user.name,
    before: { propose: access.canPropose, tâches: access.canManageTasks },
    after: { propose: data.canPropose ?? access.canPropose, tâches: data.canManageTasks ?? access.canManageTasks },
  });
  done();
}

/** Équipes et canaux exclus pour tout le monde (formulaire : cases teams[] et channels[]). */
export async function mcpSetExclusions(fd: FormData) {
  const admin = await requireAdmin();
  const teamIds = [...new Set(fd.getAll("teams").map(String))].slice(0, 500);
  const channelIds = [...new Set(fd.getAll("channels").map(String))].slice(0, 2000);
  const [teams, channels] = await Promise.all([
    db.team.findMany({ where: { id: { in: teamIds } }, select: { id: true } }),
    db.channel.findMany({ where: { id: { in: channelIds } }, select: { id: true } }),
  ]);
  const before = await getMcpSettings();
  const excludedTeamIds = teams.map((t) => t.id);
  const excludedChannelIds = channels.map((c) => c.id);
  await db.mcpSettings.upsert({ where: { id: 1 }, create: { id: 1, excludedTeamIds, excludedChannelIds }, update: { excludedTeamIds, excludedChannelIds } });
  await audit({
    actorId: admin.id,
    action: "mcp.exclude",
    targetType: "mcp",
    before: { équipes: before.excludedTeamIds.length, canaux: before.excludedChannelIds.length },
    after: { équipes: excludedTeamIds.length, canaux: excludedChannelIds.length },
  });
  done();
}

export async function mcpAdminRevokeToken(tokenId: string) {
  const admin = await requireAdmin();
  const token = await db.mcpToken.findUnique({ where: { id: tokenId }, include: { user: { select: { name: true } } } });
  if (!token) return;
  await revokeGrant(token.grantId);
  await audit({ actorId: admin.id, action: "mcp.token.revoke", targetType: "user", targetId: token.userId, targetName: token.user.name, before: { jeton: token.name } });
  done();
}
