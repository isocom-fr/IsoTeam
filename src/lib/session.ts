import "server-only";
import { cache } from "react";
import { io } from "next/cache";
import { redirect, notFound } from "next/navigation";
import { auth } from "@/auth";
import { db } from "@/lib/db";
import { channelVisibleWhere } from "@/lib/channel-access-rules";
import { UserError } from "@/lib/user-error";

/** Une seule lecture de la session et de l'utilisateur par requête, quel que soit le nombre d'appels. */
export const requireUser = cache(async () => {
  // Auth.js génère des valeurs aléatoires (crypto.getRandomValues) : io() les garde hors du prérendu statique.
  await io();
  const session = await auth();
  const id = session?.user?.id;
  if (!id) redirect("/login");
  const user = await db.user.findUnique({ where: { id } });
  if (!user || !user.active) redirect("/login");
  return user;
});

/**
 * Routes d'API : utilisateur connecté ET actif, sinon null (répondre 401).
 * Les jetons de session restent valides après une désactivation : il faut revérifier le compte à chaque appel.
 */
export async function apiUser() {
  const id = (await auth())?.user?.id;
  if (!id) return null;
  const user = await db.user.findUnique({ where: { id } });
  return user?.active ? user : null;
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
      include: { channel: { include: { team: { select: { slug: true } } } } },
    });
    if (alias) redirect(`/t/${alias.channel.team.slug}/${alias.channel.slug}`);
    notFound();
  }
  return { team, channel, membership };
}
