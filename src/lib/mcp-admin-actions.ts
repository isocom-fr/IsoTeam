"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { requireAdmin } from "@/lib/session";
import { getMcpSettings, revokeAllMcp, revokeGrant } from "@/lib/mcp/core";
import { isMcpOwner } from "@/lib/mcp/owner";
import { UserError } from "@/lib/user-error";
import { notifyInfo } from "@/lib/notify";

/**
 * Lot E1 : administration des agents IA (MCP). Seul un administrateur ouvre l'accès, personne par personne.
 * Toutes les actions sont tracées dans le journal d'audit (familles mcp.*).
 */

/** Les autres administrateurs sont prévenus de tout élargissement : personne n'ouvre l'accès en silence (audit du 28/12/2026). */
async function tellAdmins(actor: { id: string; name: string }, what: string) {
  const others = await db.user.findMany({ where: { role: "ADMIN", active: true, id: { not: actor.id } }, select: { id: true } });
  notifyInfo(others.map((u) => u.id), { title: "Agents IA : réglage modifié", intro: `${actor.name} ${what}`, cta: "Voir les réglages", href: "/admin/agents" });
}

/**
 * Ouvrir ou élargir l'accès des agents IA : réservé au responsable désigné (MCP_ADMIN_EMAIL, décision de Mat).
 * Les autres administrateurs gardent ce qui protège : couper, retirer une personne, révoquer, exclure.
 */
async function requireMcpOwner() {
  const admin = await requireAdmin();
  if (!isMcpOwner(admin.email)) throw new UserError("Seul le responsable des agents IA peut ouvrir ou élargir cet accès.");
  return admin;
}

const done = () => {
  revalidatePath("/admin/agents", "layout");
  revalidatePath("/compte");
};

export async function mcpSetEnabled(on: boolean) {
  const admin = on ? await requireMcpOwner() : await requireAdmin();
  const before = await getMcpSettings();
  await db.mcpSettings.upsert({ where: { id: 1 }, create: { id: 1, enabled: on }, update: { enabled: on } });
  if (before.enabled !== on) await audit({ actorId: admin.id, action: "mcp.enable", targetType: "mcp", before: { activé: before.enabled }, after: { activé: on } });
  if (before.enabled !== on) await tellAdmins(admin, on ? "a ouvert l’accès des agents IA aux personnes autorisées." : "a coupé l’accès des agents IA.");
  done();
}

export async function mcpGrant(userId: string) {
  const admin = await requireMcpOwner();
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
  await tellAdmins(admin, `a autorisé ${target.id === admin.id ? "son propre compte" : target.name} à connecter un agent IA.`);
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
  const admin = rights.canPropose || rights.canManageTasks ? await requireMcpOwner() : await requireAdmin();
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
  if (data.canPropose || data.canManageTasks) await tellAdmins(admin, `a permis à l’agent IA de ${access.user.name} de ${data.canPropose ? "proposer des messages" : "créer et modifier des tâches"}.`);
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
  if (before.excludedTeamIds.some((id) => !excludedTeamIds.includes(id)) || before.excludedChannelIds.some((id) => !excludedChannelIds.includes(id))) await requireMcpOwner();
  await db.mcpSettings.upsert({ where: { id: 1 }, create: { id: 1, excludedTeamIds, excludedChannelIds }, update: { excludedTeamIds, excludedChannelIds } });
  await audit({
    actorId: admin.id,
    action: "mcp.exclude",
    targetType: "mcp",
    before: { équipes: before.excludedTeamIds.length, canaux: before.excludedChannelIds.length },
    after: { équipes: excludedTeamIds.length, canaux: excludedChannelIds.length },
  });
  const opened = before.excludedTeamIds.filter((id) => !excludedTeamIds.includes(id)).length + before.excludedChannelIds.filter((id) => !excludedChannelIds.includes(id)).length;
  if (opened) await tellAdmins(admin, `a retiré ${opened} équipe${opened > 1 ? "s" : ""} ou ${opened > 1 ? "canaux" : "canal"} de la liste des exclusions : les agents IA peuvent les lire.`);
  done();
}

export async function mcpAdminRevokeToken(tokenId: string) {
  const admin = await requireAdmin();
  const token = await db.mcpToken.findUnique({ where: { id: tokenId }, include: { user: { select: { name: true } } } });
  if (!token) return;
  await revokeGrant(token.userId, token.grantId);
  await audit({ actorId: admin.id, action: "mcp.token.revoke", targetType: "user", targetId: token.userId, targetName: token.user.name, before: { jeton: token.name } });
  done();
}
