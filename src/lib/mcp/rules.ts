import { createHash, randomBytes } from "node:crypto";

/**
 * Lot E : règles pures du serveur MCP (sans base de données), testées dans tests/mcp-regles.test.ts.
 * Principes : fermé par défaut, droits IsoTeams appliqués tels quels, jetons hachés, journal sans contenu.
 */

export const PERSONAL_PREFIX = "isot_";
export const ACCESS_PREFIX = "isoa_";
export const REFRESH_PREFIX = "isor_";
export const CODE_PREFIX = "isoc_";
/** Durée de vie d'un jeton personnel et d'une connexion OAuth (jeton de rafraîchissement). */
export const TOKEN_DAYS = 90;
/** Durée de vie d'un jeton d'accès OAuth. */
export const ACCESS_TOKEN_SECONDS = 3600;
/** Durée de vie d'un code d'autorisation OAuth. */
export const CODE_SECONDS = 300;
export const RATE_PER_MINUTE = 60;
export const MAX_MESSAGES = 200;
/** Taille maximale d'une réponse (caractères) : au-delà, Claude la refuse ou la tronque sans le dire. */
export const MAX_REPLY = 90_000;
/** Connexions Claude actives par personne : au-delà, la plus ancienne est fermée. */
export const MAX_CONNECTIONS = 10;
/** Un jeton de rafraîchissement remplacé reste accepté ce temps-là : les clients de Claude en envoient parfois deux à la fois. */
export const ROTATION_GRACE_MS = 5 * 60_000;
export const PROPOSAL_HOURS = 24;
export const LOG_MONTHS = 12;
export const MAX_ACTIVE_TOKENS = 10;
export const AI_WARNING = "Les messages que l'agent lit sont transmis au fournisseur de l'IA (par exemple Anthropic pour Claude).";

export const DAY_MS = 86400_000;

export const hashToken = (secret: string) => createHash("sha256").update(secret, "utf8").digest("hex");

/** Secret opaque aléatoire (256 bits), préfixé pour être reconnaissable dans un gestionnaire de secrets. */
export const newSecret = (prefix: string) => prefix + randomBytes(32).toString("base64url");

/** Jeton porteur d'un en-tête Authorization, ou null. */
export function bearer(header: string | null | undefined): string | null {
  if (!header) return null;
  const m = /^Bearer\s+([A-Za-z0-9._~+/=-]{20,200})\s*$/i.exec(header);
  return m ? m[1] : null;
}

export type Visibility = "all" | "selection" | "none";
export const VISIBILITIES: Visibility[] = ["all", "selection", "none"];
export const asVisibility = (v: unknown): Visibility => (VISIBILITIES.includes(v as Visibility) ? (v as Visibility) : "none");

export type ScopeSettings = { excludedChannelIds: string[]; excludedTeamIds: string[] };
export type ScopeAccess = { visibility: string; selectedConversationIds: string[]; selectedChannelIds: string[] };

/** Canal exclu par l'administrateur (directement ou par son équipe) : jamais visible par un agent. */
export const channelExcluded = (ch: { id: string; teamId: string }, s: ScopeSettings) => s.excludedChannelIds.includes(ch.id) || s.excludedTeamIds.includes(ch.teamId);

/** Le choix de la personne autorise-t-il ce canal ? (les droits IsoTeams sont vérifiés à part) */
export function channelInScope(ch: { id: string; teamId: string }, s: ScopeSettings, a: ScopeAccess) {
  if (channelExcluded(ch, s)) return false;
  const v = asVisibility(a.visibility);
  return v === "all" || (v === "selection" && a.selectedChannelIds.includes(ch.id));
}

export function conversationInScope(conversationId: string, a: ScopeAccess) {
  const v = asVisibility(a.visibility);
  return v === "all" || (v === "selection" && a.selectedConversationIds.includes(conversationId));
}

/** Proposition périmée : la personne a écrit dans la conversation depuis, ou elle a plus de 24 h. */
export function proposalExpired(p: { createdAt: Date }, lastOwnMessageAt: Date | null, now = new Date()) {
  if (now.getTime() - p.createdAt.getTime() > PROPOSAL_HOURS * 3600_000) return true;
  return !!lastOwnMessageAt && lastOwnMessageAt.getTime() > p.createdAt.getTime();
}

/** Commande d'installation pour Claude Code (jeton personnel). */
export const claudeCodeCommand = (mcpUrl: string, secret: string) => `claude mcp add --transport http isoteams ${mcpUrl} --header "Authorization: Bearer ${secret}"`;

/** Fichier : jamais transmis, seulement nom, taille et lien. */
export function fileLine(f: { name: string; size: number }, href: string) {
  const kb = f.size / 1024;
  const size = kb < 1024 ? `${Math.max(1, Math.round(kb))} Ko` : `${(kb / 1024).toFixed(1).replace(".", ",")} Mo`;
  return `${f.name} (${size}) ${href}`;
}
