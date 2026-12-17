import "server-only";
import type { McpAccess, McpSettings, McpToken, User } from "@prisma/client";
import { db } from "@/lib/db";
import { appUrl } from "@/lib/mail/template";
import { LOG_MONTHS, RATE_PER_MINUTE, bearer, hashToken } from "@/lib/mcp/rules";

export const mcpPath = "/api/mcp";
export const mcpUrl = () => `${appUrl()}${mcpPath}`;
export const resourceMetadataUrl = () => `${appUrl()}/.well-known/oauth-protected-resource${mcpPath}`;

const DEFAULT_SETTINGS: McpSettings = { id: 1, enabled: false, excludedChannelIds: [], excludedTeamIds: [], updatedAt: new Date(0) };

/** Réglages (ligne unique) ; absents = fermé. */
export async function getMcpSettings(): Promise<McpSettings> {
  return (await db.mcpSettings.findUnique({ where: { id: 1 } })) ?? DEFAULT_SETTINGS;
}

/** Accès actif d'une personne (accordé, non retiré, compte actif), ou null. */
export async function activeAccess(userId: string) {
  const access = await db.mcpAccess.findUnique({ where: { userId }, include: { user: { select: { active: true, deletedAt: true } } } });
  if (!access || access.revokedAt || !access.user.active || access.user.deletedAt) return null;
  return access;
}

export type McpContext = {
  user: User;
  token: Pick<McpToken, "id" | "name" | "kind" | "grantId">;
  access: McpAccess;
  settings: McpSettings;
};

/**
 * Authentifie un appel : interrupteur ouvert, jeton connu, non révoqué, non expiré, de type accès,
 * compte actif, accès accordé et non retiré. Tout est revérifié à chaque appel (retrait immédiat).
 */
export async function authenticate(authorization: string | null, settings: McpSettings): Promise<McpContext | null> {
  if (!settings.enabled) return null;
  const secret = bearer(authorization);
  if (!secret) return null;
  const token = await db.mcpToken.findUnique({ where: { tokenHash: hashToken(secret) }, include: { user: { include: { mcpAccess: true } } } });
  const now = new Date();
  if (!token || token.revokedAt || token.expiresAt <= now) return null;
  if (token.kind !== "personal" && token.kind !== "oauth_access") return null;
  const { user } = token;
  const access = user.mcpAccess;
  if (!user.active || user.deletedAt || !access || access.revokedAt) return null;
  if (!token.lastUsedAt || now.getTime() - token.lastUsedAt.getTime() > 60_000) {
    await db.mcpToken.update({ where: { id: token.id }, data: { lastUsedAt: now } });
    // Connexion OAuth : la date d'utilisation s'affiche sur le jeton de rafraîchissement (ligne visible dans les listes).
    if (token.kind === "oauth_access") await db.mcpToken.updateMany({ where: { grantId: token.grantId, kind: "oauth_refresh", revokedAt: null }, data: { lastUsedAt: now } });
  }
  const { mcpAccess: _a, ...plainUser } = user;
  void _a;
  return { user: plainUser, token: { id: token.id, name: token.name, kind: token.kind, grantId: token.grantId }, access, settings };
}

/** Plus de 60 appels d'outil dans la dernière minute pour ce jeton (ou cette connexion OAuth). */
export async function overRate(ctx: McpContext) {
  const since = new Date(Date.now() - 60_000);
  const ids = ctx.token.kind === "oauth_access"
    ? (await db.mcpToken.findMany({ where: { grantId: ctx.token.grantId, kind: "oauth_access" }, select: { id: true } })).map((t) => t.id)
    : [ctx.token.id];
  const n = await db.mcpAuditLog.count({ where: { tokenId: { in: ids }, createdAt: { gte: since } } });
  return n >= RATE_PER_MINUTE;
}

/** Journal d'un appel : personne, outil, cible, date, résultat. Jamais de contenu. */
export async function logCall(ctx: McpContext, tool: string, target: { type?: string; id?: string | null } | null, ok: boolean) {
  try {
    await db.mcpAuditLog.create({ data: { userId: ctx.user.id, tokenId: ctx.token.id, tool, targetType: target?.type ?? null, targetId: target?.id ?? null, ok } });
  } catch (err) {
    console.error("[mcp] journal", tool, err);
  }
}

/** Révoque tous les jetons d'une personne (retrait d'accès, désactivation, suppression) et périme ses propositions. */
export async function revokeAllMcp(userId: string) {
  const now = new Date();
  await db.$transaction([
    db.mcpToken.updateMany({ where: { userId, revokedAt: null }, data: { revokedAt: now } }),
    db.mcpOAuthCode.updateMany({ where: { userId, usedAt: null }, data: { usedAt: now } }),
    db.mcpProposal.updateMany({ where: { userId, status: "pending" }, data: { status: "expired", decidedAt: now } }),
  ]);
}

/** Révoque une connexion (jeton personnel, ou jetons d'accès et de rafraîchissement OAuth liés). */
export async function revokeGrant(grantId: string) {
  await db.mcpToken.updateMany({ where: { grantId, revokedAt: null }, data: { revokedAt: new Date() } });
}

/** Jetons affichés : personnels et connexions OAuth (une ligne par connexion), actifs. */
export function visibleTokensWhere(userId?: string) {
  return { ...(userId ? { userId } : {}), kind: { in: ["personal", "oauth_refresh"] }, revokedAt: null, expiresAt: { gt: new Date() } };
}

/** Purge quotidienne : journal de plus de 12 mois, jetons et codes périmés depuis plus de 30 jours. */
export async function purgeMcp(now = new Date()) {
  const limit = new Date(now);
  limit.setUTCMonth(limit.getUTCMonth() - LOG_MONTHS);
  const old = new Date(now.getTime() - 30 * 86400_000);
  const [log] = await db.$transaction([
    db.mcpAuditLog.deleteMany({ where: { createdAt: { lt: limit } } }),
    db.mcpToken.deleteMany({ where: { OR: [{ expiresAt: { lt: old } }, { revokedAt: { lt: old } }] } }),
    db.mcpOAuthCode.deleteMany({ where: { expiresAt: { lt: old } } }),
  ]);
  return log.count;
}
