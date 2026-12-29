import "server-only";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { withLock } from "@/lib/lock";
import { activeAccess, getMcpSettings, revokeGrant } from "@/lib/mcp/core";
import { ACCESS_PREFIX, ACCESS_TOKEN_SECONDS, CODE_PREFIX, CODE_SECONDS, DAY_MS, MAX_CONNECTIONS, REFRESH_PREFIX, ROTATION_GRACE_MS, TOKEN_DAYS, hashToken, newSecret } from "@/lib/mcp/rules";
import { OAUTH_SCOPE, connectionName, pkceOk, redirectMatches, validClientId } from "@/lib/mcp/oauth-rules";

/**
 * Lot E4 : serveur d'autorisation OAuth 2.1 intégré (code + PKCE, jetons opaques hachés, sans secret ni jeton signé).
 * Client accepté : l'identité publiée de Claude (Client ID Metadata Document) sur claude.ai ou claude.com.
 */

export type ClientInfo = { clientId: string; name: string; host: string; redirectUris: string[] };

const cache = new Map<string, { until: number; info: ClientInfo | null }>();
const remember = (clientId: string, info: ClientInfo | null) => {
  if (cache.size > 200) cache.clear();
  cache.set(clientId, { until: Date.now() + (info ? 300_000 : 60_000), info });
  return info;
};

/** Lit le document publié du client (https, hôte Claude, sans redirection, 64 Ko et 5 s au plus, cache 5 min, échec retenu 1 min). */
export async function clientMetadata(clientId: string): Promise<ClientInfo | null> {
  const url = validClientId(clientId);
  if (!url) return null;
  const hit = cache.get(clientId);
  if (hit && Date.now() < hit.until) return hit.info;
  try {
    const res = await fetch(url, { redirect: "error", signal: AbortSignal.timeout(5000), headers: { accept: "application/json" }, cache: "no-store" });
    if (!res.ok) return remember(clientId, null);
    const raw = await res.text();
    if (raw.length > 65536) return remember(clientId, null);
    const doc = JSON.parse(raw) as { client_id?: unknown; client_name?: unknown; redirect_uris?: unknown };
    if (doc.client_id !== clientId || !Array.isArray(doc.redirect_uris)) return remember(clientId, null);
    const info: ClientInfo = {
      clientId,
      host: url.hostname,
      name: typeof doc.client_name === "string" ? doc.client_name.replace(/[^\p{L}\p{N} .,'’()-]/gu, "").slice(0, 60) || "Claude" : "Claude",
      redirectUris: doc.redirect_uris.filter((u): u is string => typeof u === "string").slice(0, 20),
    };
    return remember(clientId, info);
  } catch (e) {
    console.error("[oauth] métadonnées client", clientId, e instanceof Error ? e.message : e);
    return remember(clientId, null);
  }
}

export const clientAllowsRedirect = (info: ClientInfo, redirectUri: string) => info.redirectUris.some((r) => redirectMatches(r, redirectUri));

/** Code d'autorisation à usage unique (5 minutes), stocké haché. */
export async function createCode(input: { userId: string; clientId: string; clientName: string; redirectUri: string; codeChallenge: string }) {
  const code = newSecret(CODE_PREFIX);
  await db.mcpOAuthCode.create({
    data: { ...input, codeHash: hashToken(code), scope: OAUTH_SCOPE, expiresAt: new Date(Date.now() + CODE_SECONDS * 1000) },
  });
  return code;
}

export class OAuthError extends Error {
  constructor(public code: "invalid_request" | "invalid_grant" | "unsupported_grant_type" | "invalid_client" | "access_denied", message: string) {
    super(message);
  }
}

/** Accès toujours valable : interrupteur ouvert, personne autorisée, compte actif. */
async function assertStillAllowed(userId: string) {
  const settings = await getMcpSettings();
  if (!settings.enabled || !(await activeAccess(userId))) throw new OAuthError("invalid_grant", "Accès aux agents IA retiré.");
}

async function issue(tx: Prisma.TransactionClient, userId: string, grantId: string, clientId: string, name: string, refreshExpiresAt: Date) {
  const access = newSecret(ACCESS_PREFIX);
  const refresh = newSecret(REFRESH_PREFIX);
  await tx.mcpToken.createMany({
    data: [
      { userId, name, kind: "oauth_access", tokenHash: hashToken(access), grantId, clientId, expiresAt: new Date(Date.now() + ACCESS_TOKEN_SECONDS * 1000) },
      { userId, name, kind: "oauth_refresh", tokenHash: hashToken(refresh), grantId, clientId, expiresAt: refreshExpiresAt },
    ],
  });
  return { access_token: access, token_type: "Bearer", expires_in: ACCESS_TOKEN_SECONDS, refresh_token: refresh, scope: OAUTH_SCOPE };
}

/** Échange du code (grant_type=authorization_code) : usage unique, même client, même adresse de retour, PKCE. */
export async function exchangeCode(p: { code: string; redirectUri: string; clientId: string; verifier: string }) {
  if (!p.code || !p.verifier || !p.clientId) throw new OAuthError("invalid_request", "Paramètres manquants.");
  const row = await db.mcpOAuthCode.findUnique({ where: { codeHash: hashToken(p.code) } });
  if (!row || row.expiresAt <= new Date() || row.clientId !== p.clientId || row.redirectUri !== p.redirectUri || !pkceOk(p.verifier, row.codeChallenge))
    throw new OAuthError("invalid_grant", "Code invalide.");
  // Usage unique, même en cas d'appels simultanés.
  const used = await db.mcpOAuthCode.updateMany({ where: { id: row.id, usedAt: null }, data: { usedAt: new Date() } });
  if (used.count !== 1) {
    // Code rejoué : on révoque ce qui a pu être émis avec lui (RFC 9700 §4.2.4).
    await revokeGrant(row.userId, `code:${row.id}`);
    throw new OAuthError("invalid_grant", "Code déjà utilisé.");
  }
  return withLock(`mcp:${row.userId}`, async (tx) => {
    await assertStillAllowed(row.userId);
    // Connexions Claude en trop : les plus anciennes sont fermées (rien ne les remplaçait, elles s'accumulaient).
    const live = await tx.mcpToken.findMany({ where: { userId: row.userId, kind: "oauth_refresh", revokedAt: null, expiresAt: { gt: new Date() } }, orderBy: { createdAt: "desc" }, select: { grantId: true } });
    const extra = [...new Set(live.map((t) => t.grantId))].slice(MAX_CONNECTIONS - 1);
    if (extra.length) await tx.mcpToken.updateMany({ where: { grantId: { in: extra }, revokedAt: null }, data: { revokedAt: new Date() } });
    return issue(tx, row.userId, `code:${row.id}`, row.clientId, connectionName(row.redirectUri), new Date(Date.now() + TOKEN_DAYS * DAY_MS));
  });
}

/**
 * Rafraîchissement avec rotation : l'ancien jeton est remplacé, la connexion garde son échéance de 90 jours.
 * Les clients de Claude envoient parfois deux demandes à quelques millisecondes d'écart, ou répètent une demande dont la
 * réponse s'est perdue : un jeton remplacé depuis moins de 5 minutes donne encore de nouveaux jetons tant que la connexion
 * vit (audit du 28/12/2026 : la connexion entière était coupée). Au-delà, sa réutilisation révoque toute la connexion.
 */
export async function refreshTokens(p: { refreshToken: string; clientId: string }) {
  if (!p.refreshToken) throw new OAuthError("invalid_request", "Paramètres manquants.");
  const found = await db.mcpToken.findUnique({ where: { tokenHash: hashToken(p.refreshToken) } });
  if (!found || found.kind !== "oauth_refresh") throw new OAuthError("invalid_grant", "Jeton invalide.");
  if (p.clientId && found.clientId !== p.clientId) throw new OAuthError("invalid_grant", "Jeton invalide.");
  await assertStillAllowed(found.userId);
  // Un seul renouvellement (ou une seule révocation) à la fois pour la personne.
  const issued = await withLock(`mcp:${found.userId}`, async (tx) => {
    const row = await tx.mcpToken.findUniqueOrThrow({ where: { id: found.id } });
    const now = new Date();
    if (row.expiresAt <= now) return null;
    const grant = { grantId: row.grantId };
    if (row.revokedAt) {
      const recent = row.rotatedAt && now.getTime() - row.rotatedAt.getTime() < ROTATION_GRACE_MS;
      const alive = await tx.mcpToken.count({ where: { ...grant, kind: "oauth_refresh", revokedAt: null, expiresAt: { gt: now } } });
      if (!recent || !alive) {
        await tx.mcpToken.updateMany({ where: { ...grant, revokedAt: null }, data: { revokedAt: now } });
        await tx.mcpToken.updateMany({ where: { ...grant, rotatedAt: { not: null } }, data: { rotatedAt: null } });
        return null;
      }
    } else {
      await tx.mcpToken.update({ where: { id: row.id }, data: { revokedAt: now, rotatedAt: now } });
      // Jumeau d'un renouvellement précédent, jamais utilisé : remplacé en même temps.
      await tx.mcpToken.updateMany({ where: { ...grant, kind: "oauth_refresh", revokedAt: null, createdAt: { lt: new Date(now.getTime() - ROTATION_GRACE_MS) } }, data: { revokedAt: now, rotatedAt: now } });
      // Anciens jetons d'accès : encore valables quelques minutes, le temps que les appels en cours finissent.
      await tx.mcpToken.updateMany({ where: { ...grant, kind: "oauth_access", revokedAt: null, expiresAt: { gt: new Date(now.getTime() + ROTATION_GRACE_MS) } }, data: { expiresAt: new Date(now.getTime() + ROTATION_GRACE_MS) } });
    }
    return issue(tx, row.userId, row.grantId, row.clientId ?? "", row.name, row.expiresAt);
  });
  if (!issued) throw new OAuthError("invalid_grant", "Jeton révoqué ou expiré.");
  return issued;
}

/** Révocation (RFC 7009) : toute la connexion du jeton présenté. Réponse identique que le jeton existe ou non. */
export async function revokeByToken(token: string) {
  if (!token) return;
  const row = await db.mcpToken.findUnique({ where: { tokenHash: hashToken(token) }, select: { grantId: true, kind: true, userId: true } });
  if (row && row.kind !== "personal") await revokeGrant(row.userId, row.grantId);
}

