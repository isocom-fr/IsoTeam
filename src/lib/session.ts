import "server-only";
import { cache } from "react";
import { io } from "next/cache";
import { redirect, notFound } from "next/navigation";
import { auth } from "@/auth";
import { db } from "@/lib/db";
import { commonStamp } from "@/lib/changes";
import { canSeeChannel, channelVisibleWhere } from "@/lib/channel-access-rules";
import { UserError } from "@/lib/user-error";

/**
 * Compte de la session, lu une seule fois par requête : actif, et session encore valable (numéro de version égal à
 * celui du compte : un changement de mot de passe ou « Déconnecter partout » l'incrémente). Sinon null.
 * Les jetons de session restent valides après une désactivation : d'où la relecture du compte à chaque requête.
 * Seul point d'entrée pour savoir qui est connecté : ne pas lire auth() directement ailleurs.
 */
export const currentAccount = cache(async () => {
  const session = await auth();
  const id = session?.user?.id;
  if (!id) return null;
  const user = await db.user.findUnique({ where: { id } });
  if (!user || !user.active || user.sessionVersion !== (session.sv ?? 0)) return null;
  return user;
});

/** Pages et actions : le compte connecté, sinon retour à la connexion. */
export const requireUser = cache(async () => {
  // Auth.js génère des valeurs aléatoires (crypto.getRandomValues) : io() les garde hors du prérendu statique.
  await io();
  const user = await currentAccount();
  if (!user) redirect("/login");
  // Lue avant toute donnée de la page (voir changes.ts) : un changement arrivé pendant le rendu sera vu ensuite.
  await commonStamp(user.id);
  return user;
});

/** Routes d'API : le compte connecté, sinon null (répondre 401). */
export async function apiUser() {
  return currentAccount();
}

/** Réservé aux administrateurs : 404 pour les autres (on ne révèle pas l'existence de la page). */
export async function requireAdmin() {
  const user = await requireUser();
  if (user.role !== "ADMIN") notFound();
  return user;
}

export const signupOpen = () => process.env.ALLOW_SIGNUP === "true";

/** Loads a team by slug and the viewer's membership. 404 if private and not a member. */
export async function getTeamForUser(slug: string, userId: string) {
  const team = await db.team.findUnique({
    where: { slug },
    include: {
      // Canaux privés (lot C6) : seulement ceux dont la personne est membre.
      channels: { where: channelVisibleWhere(userId), orderBy: [{ isDefault: "desc" }, { name: "asc" }] },
      memberships: { where: { userId } },
      _count: { select: { memberships: true } },
    },
  });
  if (!team) notFound();
  const membership = team.memberships[0] ?? null;
  if (!membership && team.visibility === "PRIVATE") notFound();
  return { team, membership };
}

export async function requireMember(teamId: string, userId: string) {
  const m = await db.membership.findUnique({ where: { userId_teamId: { userId, teamId } } });
  if (!m) throw new UserError("Vous n’êtes pas membre de cette équipe.");
  return m;
}

export async function getChannelForUser(teamSlug: string, channelSlug: string, userId: string) {
  const { team, membership } = await getTeamForUser(teamSlug, userId);
  const slug = decodeURIComponent(channelSlug);
  const channel = team.channels.find((c) => c.slug === slug);
  if (!channel) {
    // Canal fusionné dans un autre : l'ancienne adresse redirige vers le canal cible.
    const alias = await db.channelAlias.findUnique({
      where: { teamId_slug: { teamId: team.id, slug } },
      include: { channel: { include: { team: { select: { slug: true, visibility: true, memberships: { where: { userId }, select: { id: true } } } }, channelMembers: { where: { userId }, select: { userId: true } } } } },
    });
    // Équipe ou canal d'arrivée privé : son nom ne sort pas dans l'adresse.
    const open = alias && (alias.channel.team.visibility !== "PRIVATE" || alias.channel.team.memberships.length > 0) && canSeeChannel(alias.channel, alias.channel.channelMembers.length > 0);
    if (alias && open) redirect(`/t/${alias.channel.team.slug}/${alias.channel.slug}`);
    notFound();
  }
  return { team, channel, membership };
}
