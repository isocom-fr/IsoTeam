"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { requireUser } from "@/lib/session";
import { channelVisibleWhere } from "@/lib/channel-access-rules";
import { activeAccess, getMcpSettings, mcpUrl, revokeGrant } from "@/lib/mcp/core";
import { DAY_MS, MAX_ACTIVE_TOKENS, PERSONAL_PREFIX, TOKEN_DAYS, asVisibility, channelExcluded, claudeCodeCommand, hashToken, newSecret } from "@/lib/mcp/rules";
import { UserError } from "@/lib/user-error";

/**
 * Lot E1 : Mon compte › Agents IA. La personne ne peut que restreindre (choix des conversations) et gérer ses jetons ;
 * elle ne peut ni s'autoriser ni élargir ses droits. Chaque action revérifie l'interrupteur et l'accès.
 */

async function requireMcpUser() {
  const user = await requireUser();
  const settings = await getMcpSettings();
  const access = settings.enabled ? await activeAccess(user.id) : null;
  if (!access) throw new UserError("Les agents IA ne vous sont pas ouverts.");
  return { user, settings, access };
}

const done = () => revalidatePath("/compte");

export async function mcpAcceptWarning() {
  const { user } = await requireMcpUser();
  await db.mcpAccess.update({ where: { userId: user.id }, data: { warningAcceptedAt: new Date() } });
  done();
}

/** Conversations et canaux visibles par l'agent : toutes, une sélection ou aucune. */
export async function mcpSetVisibility(fd: FormData) {
  const { user, settings } = await requireMcpUser();
  const visibility = asVisibility(fd.get("visibility"));
  let selectedConversationIds: string[] = [];
  let selectedChannelIds: string[] = [];
  if (visibility === "selection") {
    const convIds = [...new Set(fd.getAll("conversations").map(String))].slice(0, 1000);
    const chIds = [...new Set(fd.getAll("channels").map(String))].slice(0, 1000);
    const [convs, channels] = await Promise.all([
      db.conversation.findMany({ where: { id: { in: convIds }, members: { some: { userId: user.id } } }, select: { id: true } }),
      db.channel.findMany({ where: { id: { in: chIds }, AND: [channelVisibleWhere(user.id), { team: { OR: [{ visibility: "PUBLIC" }, { memberships: { some: { userId: user.id } } }] } }] }, select: { id: true, teamId: true } }),
    ]);
    selectedConversationIds = convs.map((c) => c.id);
    selectedChannelIds = channels.filter((c) => !channelExcluded(c, settings)).map((c) => c.id);
  }
  await db.mcpAccess.update({ where: { userId: user.id }, data: { visibility, selectedConversationIds, selectedChannelIds } });
  done();
}

export type TokenState = { error?: string; secret?: string; command?: string; name?: string } | undefined;

/** Crée un jeton personnel : affiché une seule fois, stocké haché, valable 90 jours. */
export async function mcpCreateToken(_: TokenState, fd: FormData): Promise<TokenState> {
  let ctx;
  try {
    ctx = await requireMcpUser();
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Refusé." };
  }
  if (!ctx.access.warningAcceptedAt) return { error: "Acceptez d’abord l’avertissement ci-dessus." };
  const name = String(fd.get("name") ?? "").replace(/\s+/g, " ").trim().slice(0, 60);
  if (name.length < 2) return { error: "Donnez un nom au jeton (par exemple « Claude Code bureau »)." };
  const active = await db.mcpToken.count({ where: { userId: ctx.user.id, kind: "personal", revokedAt: null, expiresAt: { gt: new Date() } } });
  if (active >= MAX_ACTIVE_TOKENS) return { error: `${MAX_ACTIVE_TOKENS} jetons actifs au plus : révoquez-en un.` };
  const secret = newSecret(PERSONAL_PREFIX);
  await db.mcpToken.create({
    data: { userId: ctx.user.id, name, kind: "personal", tokenHash: hashToken(secret), grantId: randomUUID(), expiresAt: new Date(Date.now() + TOKEN_DAYS * DAY_MS) },
  });
  await audit({ actorId: ctx.user.id, action: "mcp.token.create", targetType: "user", targetId: ctx.user.id, targetName: ctx.user.name, after: { jeton: name } });
  done();
  return { secret, name, command: claudeCodeCommand(mcpUrl(), secret) };
}

/** Révocation par la personne (possible même si l'accès ou l'interrupteur sont coupés). */
export async function mcpRevokeMyToken(tokenId: string) {
  const user = await requireUser();
  const token = await db.mcpToken.findFirst({ where: { id: tokenId, userId: user.id } });
  if (!token) return;
  await revokeGrant(token.userId, token.grantId);
  await audit({ actorId: user.id, action: "mcp.token.revoke", targetType: "user", targetId: user.id, targetName: user.name, before: { jeton: token.name } });
  done();
}
