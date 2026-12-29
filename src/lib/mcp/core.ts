import "server-only";
import type { McpAccess, McpSettings, McpToken, User } from "@prisma/client";
import { db } from "@/lib/db";
import { withLock } from "@/lib/lock";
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
  /** Un outil a été exécuté pendant cette requête (sinon : outil inconnu ou paramètres invalides, tracés à part) */
  called?: boolean;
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

type LogTarget = { type?: string; id?: string | null } | null | undefined;

/**
 * Inscrit l'appel au journal (personne, jeton, outil, cible, date ; jamais de contenu) avant de le servir, et compte en même
 * temps la limite de 60 par minute : 200 appels simultanés passaient tous (audit du 28/12/2026). « over » : limite atteinte.
 */
export async function startCall(ctx: McpContext, tool: string, target: LogTarget): Promise<string | "over"> {
  return withLock(`mcp-appels:${ctx.token.grantId}`, async (tx) => {
    const since = new Date(Date.now() - 60_000);
    const ids = ctx.token.kind === "oauth_access"
      ? (await tx.mcpToken.findMany({ where: { grantId: ctx.token.grantId, kind: "oauth_access" }, select: { id: true } })).map((t) => t.id)
      : [ctx.token.id];
    const n = await tx.mcpAuditLog.count({ where: { tokenId: { in: ids }, createdAt: { gte: since } } });
    // Une ligne « refusé » au premier dépassement seulement : le journal ne grossit pas avec un agent emballé.
    if (n > RATE_PER_MINUTE) return "over";
    const row = await tx.mcpAuditLog.create({ data: { userId: ctx.user.id, tokenId: ctx.token.id, tokenName: ctx.token.name, tool: tool.slice(0, 60), targetType: target?.type ?? null, targetId: target?.id?.slice(0, 64) ?? null, ok: false } });
    return n >= RATE_PER_MINUTE ? "over" : row.id;
  });
}

/** Appel servi : la ligne du journal passe à « réussi », avec la cible réelle. */
export async function endCall(id: string, target: LogTarget) {
  await db.mcpAuditLog
    .update({ where: { id }, data: { ok: true, ...(target ? { targetType: target.type ?? null, targetId: target.id ?? null } : {}) } })
    .catch((err: unknown) => console.error("[mcp] journal", err));
}

/** Révoque tous les jetons d'une personne (retrait d'accès, désactivation, suppression) et périme ses propositions. */
export async function revokeAllMcp(userId: string) {
  const now = new Date();
  // Même verrou que le renouvellement : une révocation lancée au même instant gagne toujours.
  await withLock(`mcp:${userId}`, async (tx) => {
    await tx.mcpToken.updateMany({ where: { userId, revokedAt: null }, data: { revokedAt: now, rotatedAt: null } });
    await tx.mcpToken.updateMany({ where: { userId, rotatedAt: { not: null } }, data: { rotatedAt: null } });
    await tx.mcpOAuthCode.updateMany({ where: { userId, usedAt: null }, data: { usedAt: now } });
    await tx.mcpProposal.updateMany({ where: { userId, status: "pending" }, data: { status: "expired", decidedAt: now } });
  });
}

/** Révoque une connexion (jeton personnel, ou jetons d'accès et de rafraîchissement OAuth liés). */
export async function revokeGrant(userId: string, grantId: string) {
  await withLock(`mcp:${userId}`, async (tx) => {
    await tx.mcpToken.updateMany({ where: { grantId, revokedAt: null }, data: { revokedAt: new Date() } });
    await tx.mcpToken.updateMany({ where: { grantId, rotatedAt: { not: null } }, data: { rotatedAt: null } });
  });
}

/** Une ligne par connexion : pendant un renouvellement, deux jetons de la même connexion peuvent être valables. */
export function onePerGrant<T extends { grantId: string }>(tokens: T[]): T[] {
  const seen = new Set<string>();
  return tokens.filter((t) => !seen.has(t.grantId) && !!seen.add(t.grantId));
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
