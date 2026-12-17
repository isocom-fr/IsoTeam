import "server-only";
import { db } from "@/lib/db";
import { activeAccess, getMcpSettings } from "@/lib/mcp/core";
import { ACCESS_PREFIX, ACCESS_TOKEN_SECONDS, CODE_PREFIX, CODE_SECONDS, DAY_MS, REFRESH_PREFIX, TOKEN_DAYS, hashToken, newSecret } from "@/lib/mcp/rules";
import { OAUTH_SCOPE, connectionName, pkceOk, redirectMatches, validClientId } from "@/lib/mcp/oauth-rules";

/**
 * Lot E4 : serveur d'autorisation OAuth 2.1 intégré (code + PKCE, jetons opaques hachés, sans secret ni jeton signé).
 * Client accepté : l'identité publiée de Claude (Client ID Metadata Document) sur claude.ai ou claude.com.
 */

export type ClientInfo = { clientId: string; name: string; host: string; redirectUris: string[] };

const cache = new Map<string, { at: number; info: ClientInfo }>();

/** Lit le document publié du client (https, hôte Claude, sans redirection, 64 Ko et 5 s au plus, cache 5 min). */
export async function clientMetadata(clientId: string): Promise<ClientInfo | null> {
  const url = validClientId(clientId);
  if (!url) return null;
  const hit = cache.get(clientId);
  if (hit && Date.now() - hit.at < 300_000) return hit.info;
  try {
    const res = await fetch(url, { redirect: "error", signal: AbortSignal.timeout(5000), headers: { accept: "application/json" }, cache: "no-store" });
    if (!res.ok) return null;
    const raw = await res.text();
    if (raw.length > 65536) return null;
    const doc = JSON.parse(raw) as { client_id?: unknown; client_name?: unknown; redirect_uris?: unknown };
    if (doc.client_id !== clientId || !Array.isArray(doc.redirect_uris)) return null;
    const info: ClientInfo = {
      clientId,
      host: url.hostname,
      name: typeof doc.client_name === "string" ? doc.client_name.replace(/[^\p{L}\p{N} .,'’()-]/gu, "").slice(0, 60) || "Claude" : "Claude",
      redirectUris: doc.redirect_uris.filter((u): u is string => typeof u === "string").slice(0, 20),
    };
    cache.set(clientId, { at: Date.now(), info });
    return info;
  } catch (e) {
    console.error("[oauth] métadonnées client", clientId, e instanceof Error ? e.message : e);
    return null;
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

async function issue(userId: string, grantId: string, clientId: string, name: string, refreshExpiresAt: Date) {
  const access = newSecret(ACCESS_PREFIX);
  const refresh = newSecret(REFRESH_PREFIX);
  await db.mcpToken.createMany({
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
    await db.mcpToken.updateMany({ where: { grantId: `code:${row.id}`, revokedAt: null }, data: { revokedAt: new Date() } });
    throw new OAuthError("invalid_grant", "Code déjà utilisé.");
  }
  await assertStillAllowed(row.userId);
  return issue(row.userId, `code:${row.id}`, row.clientId, connectionName(row.redirectUri), new Date(Date.now() + TOKEN_DAYS * DAY_MS));
}

/**
 * Rafraîchissement avec rotation : l'ancien jeton de rafraîchissement est révoqué, la connexion garde son échéance
 * de 90 jours. Un jeton de rafraîchissement déjà utilisé et présenté à nouveau révoque toute la connexion.
 */
export async function refreshTokens(p: { refreshToken: string; clientId: string }) {
  if (!p.refreshToken) throw new OAuthError("invalid_request", "Paramètres manquants.");
  const row = await db.mcpToken.findUnique({ where: { tokenHash: hashToken(p.refreshToken) } });
  if (!row || row.kind !== "oauth_refresh") throw new OAuthError("invalid_grant", "Jeton invalide.");
  if (p.clientId && row.clientId !== p.clientId) throw new OAuthError("invalid_grant", "Jeton invalide.");
  if (row.revokedAt) {
    await db.mcpToken.updateMany({ where: { grantId: row.grantId, revokedAt: null }, data: { revokedAt: new Date() } });
    throw new OAuthError("invalid_grant", "Jeton révoqué.");
  }
  if (row.expiresAt <= new Date()) throw new OAuthError("invalid_grant", "Jeton expiré.");
  const rotated = await db.mcpToken.updateMany({ where: { id: row.id, revokedAt: null }, data: { revokedAt: new Date() } });
  if (rotated.count !== 1) throw new OAuthError("invalid_grant", "Jeton déjà utilisé.");
  await assertStillAllowed(row.userId);
  // Les anciens jetons d'accès de la connexion sont remplacés.
  await db.mcpToken.updateMany({ where: { grantId: row.grantId, kind: "oauth_access", revokedAt: null }, data: { revokedAt: new Date() } });
  return issue(row.userId, row.grantId, row.clientId ?? "", row.name, row.expiresAt);
}

/** Révocation (RFC 7009) : toute la connexion du jeton présenté. Réponse identique que le jeton existe ou non. */
export async function revokeByToken(token: string) {
  if (!token) return;
  const row = await db.mcpToken.findUnique({ where: { tokenHash: hashToken(token) }, select: { grantId: true, kind: true } });
  if (row && row.kind !== "personal") await db.mcpToken.updateMany({ where: { grantId: row.grantId, revokedAt: null }, data: { revokedAt: new Date() } });
}

