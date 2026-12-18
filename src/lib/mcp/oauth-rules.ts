import { createHash, timingSafeEqual } from "node:crypto";

/**
 * Lot E4 : règles OAuth 2.1 pures (sans base). Clients acceptés : uniquement l'identité publiée de Claude (CIMD)
 * hébergée sur claude.ai ou claude.com, avec les adresses de retour de Claude.
 */

export const OAUTH_SCOPE = "isoteams";

/** Hôtes autorisés pour un client_id (document de métadonnées publié par Anthropic). */
export const CLIENT_HOSTS = ["claude.ai", "claude.com"];

/** Adresses de retour acceptées : Claude.ai / Claude.com et la boucle locale de Claude Code (port libre). */
export const HOSTED_REDIRECTS = ["https://claude.ai/api/mcp/auth_callback", "https://claude.com/api/mcp/auth_callback"];
const LOOPBACK_HOSTS = ["localhost", "127.0.0.1", "[::1]"];

/** client_id valable : URL https d'un hôte Claude, avec un chemin, sans identifiants ni fragment. */
export function validClientId(clientId: string): URL | null {
  let u: URL;
  try {
    u = new URL(clientId);
  } catch {
    return null;
  }
  if (u.protocol !== "https:" || !CLIENT_HOSTS.includes(u.hostname) || u.port || u.username || u.password || u.hash || u.pathname === "/" || clientId.length > 300) return null;
  return u;
}

const isLoopback = (u: URL) => u.protocol === "http:" && LOOPBACK_HOSTS.includes(u.hostname);

/** Même adresse ; pour la boucle locale, le port est libre (RFC 8252 §7.3). */
export function redirectMatches(registered: string, requested: string) {
  if (registered === requested) return true;
  try {
    const a = new URL(registered);
    const b = new URL(requested);
    return isLoopback(a) && isLoopback(b) && a.hostname === b.hostname && a.pathname === b.pathname && a.search === b.search;
  } catch {
    return false;
  }
}

/** Adresse de retour acceptée par IsoTeams (indépendamment du document du client). */
export function allowedRedirect(redirectUri: string) {
  if (HOSTED_REDIRECTS.includes(redirectUri)) return true;
  try {
    const u = new URL(redirectUri);
    return isLoopback(u) && u.pathname === "/callback" && !u.username && !u.password && !u.hash;
  } catch {
    return false;
  }
}

/** Nom lisible de la connexion (affiché dans IsoTeams et dans l'historique « via … »). */
export function connectionName(redirectUri: string) {
  try {
    return isLoopback(new URL(redirectUri)) ? "Claude Code" : "Claude.ai";
  } catch {
    return "Claude";
  }
}

/** PKCE S256 : BASE64URL(SHA256(verifier)) == challenge, comparaison à temps constant. */
export function pkceOk(verifier: string, challenge: string) {
  if (!/^[A-Za-z0-9._~-]{43,128}$/.test(verifier) || !/^[A-Za-z0-9_-]{43,128}$/.test(challenge)) return false;
  const a = Buffer.from(createHash("sha256").update(verifier).digest("base64url"));
  const b = Buffer.from(challenge);
  return a.length === b.length && timingSafeEqual(a, b);
}

export type AuthorizeParams = {
  response_type: string;
  client_id: string;
  redirect_uri: string;
  code_challenge: string;
  code_challenge_method: string;
  state: string;
  scope: string;
  resource: string;
};

export const AUTHORIZE_FIELDS: (keyof AuthorizeParams)[] = ["response_type", "client_id", "redirect_uri", "code_challenge", "code_challenge_method", "state", "scope", "resource"];

export function readAuthorizeParams(get: (k: string) => string | null | undefined): AuthorizeParams {
  return Object.fromEntries(AUTHORIZE_FIELDS.map((k) => [k, String(get(k) ?? "").slice(0, 1000)])) as AuthorizeParams;
}

/**
 * Contrôle des paramètres d'autorisation, sans le document du client. Renvoie une erreur lisible ou null.
 * Les erreurs sur client_id ou redirect_uri ne doivent jamais renvoyer vers l'adresse de retour.
 */
export function checkAuthorize(p: AuthorizeParams, mcpResource: string): string | null {
  if (!validClientId(p.client_id)) return "Application non reconnue : seule l’identité publiée de Claude est acceptée.";
  if (!allowedRedirect(p.redirect_uri)) return "Adresse de retour refusée.";
  if (p.response_type !== "code") return "Type de réponse non pris en charge.";
  if (p.code_challenge_method !== "S256" || !/^[A-Za-z0-9_-]{43,128}$/.test(p.code_challenge)) return "Protection PKCE (S256) manquante.";
  if (p.resource && p.resource.replace(/\/+$/, "") !== mcpResource) return "Ressource demandée inconnue.";
  return null;
}

/** Adresse de retour avec paramètres (code ou erreur), state et émetteur (RFC 9207). */
export function redirectWith(redirectUri: string, params: Record<string, string>) {
  const u = new URL(redirectUri);
  for (const [k, v] of Object.entries(params)) if (v) u.searchParams.set(k, v);
  return u.toString();
}
