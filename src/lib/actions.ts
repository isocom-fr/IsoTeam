"use server";

import bcrypt from "bcryptjs";
import { randomBytes } from "node:crypto";
import { AuthError } from "next-auth";
import { redirect } from "next/navigation";
import { z } from "zod";
import { signIn, signOut } from "@/auth";
import { db } from "@/lib/db";
import { apiUser, requireMember, requireUser } from "@/lib/session";
import { assertConversationWritable, requireChatMessageAccess, requireConversationMember } from "@/lib/chat";
import { notifyChannelMessage, notifyChatMessage, notifyGroupAdded, notifyInfo, notifyTeamAdded } from "@/lib/notify";
import { withLock } from "@/lib/lock";
import { getStorage, logStorageError } from "@/lib/storage";
import { canWrite, policyError } from "@/lib/channel-policy";
import { logTeamEvents } from "@/lib/team-events";
import { audit } from "@/lib/audit";
import { assertChannelAccess } from "@/lib/channel-access";
import { canMerge } from "@/lib/channel-access-rules";
import { namesList, systemMessage } from "@/lib/chat-system";
import { announcementData, createCrossPosts, indexLinks } from "@/lib/post-extras";
import { notifyAckRequest } from "@/lib/ack-notify";
import { htmlToText, prepareContent } from "@/lib/rich";
import { purgeDeleted, undoDeadline } from "@/lib/deletion";
import { parisDay, statusExpiry, WORK_LOCATIONS } from "@/lib/status";
import { AVATAR_COLORS, randomColor, safeInternalPath, slugify } from "@/lib/utils";
import { isKnownEmoji } from "@/lib/emoji";
import { SUBJECT_REQUIRED } from "@/lib/announce";
import { refreshUi } from "@/lib/refresh-ui";
import { UserError } from "@/lib/user-error";
import { channelVisibleWhere } from "@/lib/channel-access-rules";
import { forgetChannelsFor } from "@/lib/team-cleanup";
import { closeOtherAccess } from "@/lib/account-access";
import { ensureResponsibles } from "@/lib/succession";

export type FormState = { error?: string; ok?: string } | undefined;

const MAX_PINS = 10;

/** Identifiant d'envoi du navigateur (voir Message.clientKey) : ignoré s'il est absent ou mal formé. */
const clientKeyOf = (v: unknown) => (typeof v === "string" && /^[A-Za-z0-9-]{8,60}$/.test(v) ? v : null);


function refreshAll() {
  refreshUi();
}

/** Adresse de retour après connexion : chemin interne seulement (voir safeInternalPath). */
function safeNext(next: FormDataEntryValue | null) {
  return safeInternalPath(typeof next === "string" ? next : "", "/accueil");
}

/* ---------- Présence ---------- */

/**
 * Dernière activité dans l'application (voir le composant Presence).
 * idle : onglet ouvert mais sans activité ; la personne passe « Absent » (activité datée d'un peu plus de 3 min)
 * au lieu de « Hors ligne », sans jamais reculer une activité plus récente.
 */
export async function heartbeat(idle = false) {
  const id = (await apiUser())?.id;
  if (!id) return;
  if (!idle) {
    await db.user.updateMany({ where: { id, active: true }, data: { lastSeenAt: new Date() } });
    return;
  }
  const at = new Date(Date.now() - 3 * 60_000 - 1000);
  await db.user.updateMany({ where: { id, active: true, OR: [{ lastSeenAt: null }, { lastSeenAt: { lt: at } }] }, data: { lastSeenAt: at } });
}

/* ---------- Auth ---------- */

export async function login(_: FormState, formData: FormData): Promise<FormState> {
  try {
    await signIn("credentials", {
      email: String(formData.get("email") ?? "").toLowerCase(),
      password: String(formData.get("password") ?? ""),
      redirectTo: safeNext(formData.get("next")),
    });
  } catch (err) {
    if (err instanceof AuthError && (err as { code?: string }).code === "trop-essais")
      return { error: "Trop d’essais de connexion. Réessayez dans 15 minutes, ou connectez-vous avec Google." };
    if (err instanceof AuthError) return { error: "Adresse e-mail ou mot de passe incorrect." };
    throw err;
  }
}

const signupSchema = z.object({
  name: z.string().trim().min(2, "Indiquez votre nom.").max(60),
  email: z.string().trim().toLowerCase().email("Cette adresse e-mail n’est pas valide."),
  password: z.string().min(8, "8 caractères minimum."),
});

export async function signup(_: FormState, formData: FormData): Promise<FormState> {
  if (process.env.ALLOW_SIGNUP !== "true") return { error: "Les comptes sont créés par un administrateur." };
  const parsed = signupSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const { name, email, password } = parsed.data;
  if (await db.user.findUnique({ where: { email } })) return { error: "Un compte existe déjà avec cette adresse." };
  await db.user.create({
    data: {
      name,
      email,
      passwordHash: await bcrypt.hash(password, 10),
      avatarColor: randomColor(AVATAR_COLORS),
    },
  });
  await signIn("credentials", { email, password, redirectTo: "/accueil" });
}

export async function loginWithGoogle(formData: FormData) {
  await signIn("google", { redirectTo: safeNext(formData.get("next")) });
}

/** « Se déconnecter de tous les appareils » (audit du 23/12/2026) : toutes les sessions, celle-ci comprise. */
export async function logoutEverywhere() {
  const user = await requireUser();
  await db.user.update({ where: { id: user.id }, data: { sessionVersion: { increment: 1 } } });
  await closeOtherAccess(user.id);
  await audit({ actorId: user.id, action: "user.logout-all", targetType: "user", targetId: user.id, targetName: user.name });
  await signOut({ redirectTo: "/login" });
}

export async function logout() {
  await signOut({ redirectTo: "/" });
}

/* ---------- Teams ---------- */

async function uniqueTeamSlug(name: string) {
  const base = slugify(name);
  let slug = base;
  for (let i = 2; await db.team.findUnique({ where: { slug } }); i++) slug = `${base}-${i}`;
  return slug;
}

const teamSchema = z.object({
  name: z.string().trim().min(2, "Donnez un nom à l’équipe.").max(50),
  description: z.string().trim().max(200).optional(),
  // Privée par défaut (décision du 30/12/2026) : qui n'est pas membre ne voit pas l'équipe et ne télécharge rien.
  visibility: z.enum(["PUBLIC", "PRIVATE"]).default("PRIVATE"),
});

export async function createTeam(_: FormState, formData: FormData): Promise<FormState> {
  const user = await requireUser();
  if (user.role !== "ADMIN") return { error: "Seuls les administrateurs peuvent créer une équipe." };
  const parsed = teamSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const slug = await uniqueTeamSlug(parsed.data.name);
  await db.team.create({
    data: {
      ...parsed.data,
      slug,
      color: randomColor(),
      createdById: user.id,
      memberships: { create: { userId: user.id, role: "OWNER" } },
      channels: { create: { name: "Général", slug: "general", isDefault: true, description: "Annonces et questions pour toute l’équipe." } },
    },
  });
  refreshAll();
  redirect(`/t/${slug}/general`);
}

async function requireOwner(teamId: string) {
  const user = await requireUser();
  const m = await requireMember(teamId, user.id);
  if (m.role !== "OWNER") throw new UserError("Seuls les propriétaires de l’équipe peuvent faire cela.");
  return user;
}

export async function updateTeam(teamId: string, _: FormState, formData: FormData): Promise<FormState> {
  await requireOwner(teamId);
  const parsed = teamSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const before = await db.team.findUniqueOrThrow({ where: { id: teamId }, select: { visibility: true, name: true } });
  // Rendre publique ouvre tout l'historique à tout le monde : confirmation obligatoire (audit du 28/12/2026).
  if (before.visibility === "PRIVATE" && parsed.data.visibility === "PUBLIC" && formData.get("confirmPublic") !== "on")
    return { error: "Cochez la case de confirmation pour rendre cette équipe publique : tout son historique deviendra lisible par tout le monde." };
  await db.team.update({ where: { id: teamId }, data: parsed.data });
  if (before.visibility !== parsed.data.visibility) {
    const me = await requireUser();
    await audit({ actorId: me.id, action: "team.visibility", targetType: "team", targetId: teamId, targetName: before.name, before: before.visibility, after: parsed.data.visibility });
  }
  refreshAll();
  return { ok: "Modifications enregistrées." };
}

export async function deleteTeam(teamId: string) {
  const owner = await requireOwner(teamId);
  const files = await db.file.findMany({ where: { teamId }, select: { storageKey: true } });
  await tellScheduledAuthors({ channel: { teamId } }, owner.id, "l’équipe a été supprimée");
  const team = await db.team.delete({ where: { id: teamId } });
  await audit({ actorId: owner.id, action: "team.delete", targetType: "team", targetId: teamId, targetName: team.name, before: { files: files.length } });
  await Promise.all(files.map((f) => getStorage().delete(f.storageKey).catch(logStorageError)));
  refreshAll();
  redirect("/teams");
}

export async function joinTeam(teamId: string) {
  const user = await requireUser();
  const team = await db.team.findUniqueOrThrow({ where: { id: teamId } });
  if (team.visibility !== "PUBLIC") throw new UserError("Cette équipe est privée.");
  await db.membership.upsert({
    where: { userId_teamId: { userId: user.id, teamId } },
    create: { userId: user.id, teamId },
    update: {},
  });
  await logTeamEvents([{ teamId, actorId: user.id, targetId: user.id, kind: "joined" }]);
  refreshAll();
  redirect(`/t/${team.slug}/general`);
}

export async function leaveTeam(teamId: string) {
  const user = await requireUser();
  const m = await requireMember(teamId, user.id);
  if (m.role === "OWNER") {
    const others = await db.membership.count({ where: { teamId, role: "OWNER", userId: { not: user.id }, user: { active: true } } });
    if (others === 0) throw new UserError("Nommez un autre propriétaire avant de quitter l’équipe.");
  }
  await db.membership.delete({ where: { id: m.id } });
  // Quitter l'équipe retire aussi de ses canaux privés (lot C6).
  await db.channelMember.deleteMany({ where: { userId: user.id, channel: { teamId } } });
  await forgetChannelsFor(user.id, { teamId });
  await ensureResponsibles(); // un canal privé garde un responsable (audit du 28/12/2026)
  await logTeamEvents([{ teamId, actorId: user.id, targetId: user.id, kind: "left" }]);
  refreshAll();
  redirect("/teams");
}

export async function addMember(teamId: string, _: FormState, formData: FormData): Promise<FormState> {
  const owner = await requireOwner(teamId);
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const target = await db.user.findUnique({ where: { email } });
  if (!target) return { error: "Aucun compte IsoTeams n’existe avec cette adresse. Choisissez la personne dans la liste proposée." };
  if (!target.active) return { error: `Le compte de ${target.name} est désactivé.` };
  const exists = await db.membership.findUnique({ where: { userId_teamId: { userId: target.id, teamId } } });
  if (exists) return { error: `${target.name} fait déjà partie de l’équipe.` };
  await db.membership.create({ data: { userId: target.id, teamId } });
  await logTeamEvents([{ teamId, actorId: owner.id, targetId: target.id, kind: "added" }]);
  notifyTeamAdded([target.id], teamId, owner.id);
  refreshAll();
  return { ok: `${target.name} ajouté(e) à l’équipe.` };
}

export async function setMemberRole(membershipId: string, role: "OWNER" | "MEMBER") {
  const m = await db.membership.findUniqueOrThrow({ where: { id: membershipId } });
  const actor = await requireOwner(m.teamId);
  if (role === "MEMBER" && m.role === "OWNER") {
    const others = await db.membership.count({ where: { teamId: m.teamId, role: "OWNER", id: { not: m.id }, user: { active: true } } });
    if (others === 0) throw new UserError("Une équipe doit garder au moins un propriétaire.");
  }
  await db.membership.update({ where: { id: membershipId }, data: { role } });
  if (role !== m.role) await logTeamEvents([{ teamId: m.teamId, actorId: actor.id, targetId: m.userId, kind: role === "OWNER" ? "owner" : "member" }]);
  refreshAll();
}

export async function removeMember(membershipId: string) {
  const m = await db.membership.findUniqueOrThrow({ where: { id: membershipId } });
  const user = await requireOwner(m.teamId);
  if (m.userId === user.id) throw new UserError("Utilisez « Quitter l’équipe » pour vous retirer.");
  await db.membership.delete({ where: { id: membershipId } });
  await db.channelMember.deleteMany({ where: { userId: m.userId, channel: { teamId: m.teamId } } }); // canaux privés (lot C6)
  await forgetChannelsFor(m.userId, { teamId: m.teamId });
  await ensureResponsibles();
  await logTeamEvents([{ teamId: m.teamId, actorId: user.id, targetId: m.userId, kind: "removed" }]);
  refreshAll();
}

/* ---------- Channels ---------- */

const channelSchema = z.object({
  name: z.string().trim().min(2, "Donnez un nom au canal.").max(40),
  description: z.string().trim().max(200).optional(),
});

export async function createChannel(teamId: string, _: FormState, formData: FormData): Promise<FormState> {
  const user = await requireUser();
  const membership = await requireMember(teamId, user.id);
  const parsed = channelSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  // Canal privé (lot C6) : créé par un propriétaire de l'équipe, qui en devient propriétaire, avec les membres choisis dans l'équipe.
  const isPrivateChannel = formData.get("visibility") === "private";
  if (isPrivateChannel && membership.role !== "OWNER") return { error: "Seuls les propriétaires de l’équipe peuvent créer un canal privé." };
  const chosen = isPrivateChannel
    ? (await db.membership.findMany({ where: { teamId, userId: { in: formData.getAll("members").map(String).filter((id) => id !== user.id) } }, select: { userId: true } })).map((m) => m.userId)
    : [];
  const RESERVED = ["files", "settings", "new-channel"];
  // Canal privé : adresse avec une fin aléatoire, pour qu'un « -2 » ne révèle pas son existence (audit du 28/12/2026).
  const base = RESERVED.includes(slugify(parsed.data.name)) ? `${slugify(parsed.data.name)}-channel` : `${slugify(parsed.data.name)}${isPrivateChannel ? `-${randomBytes(3).toString("hex")}` : ""}`;
  let slug = base;
  for (let i = 2; await db.channel.findUnique({ where: { teamId_slug: { teamId, slug } } }); i++) slug = `${base}-${i}`;
  const channel = await db.channel.create({
    data: {
      ...parsed.data,
      slug,
      teamId,
      ...(isPrivateChannel
        ? { visibility: "private", channelMembers: { create: [{ userId: user.id, role: "owner" }, ...chosen.map((userId) => ({ userId }))] } }
        : {}),
    },
    include: { team: true },
  });
  await db.channelAlias.deleteMany({ where: { teamId, slug } }); // l'adresse redevient celle du nouveau canal
  refreshAll();
  redirect(`/t/${channel.team.slug}/${channel.slug}`);
}

export async function updateChannel(channelId: string, _: FormState, formData: FormData): Promise<FormState> {
  const channel = await db.channel.findUniqueOrThrow({ where: { id: channelId } });
  // Nom et description réservés aux propriétaires de l'équipe (choix de Mat, 23/12/2026).
  const user = await requireOwner(channel.teamId);
  await assertChannelAccess(channelId, user.id);
  const parsed = channelSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  await db.channel.update({ where: { id: channelId }, data: parsed.data });
  refreshAll();
  return { ok: "Modifications enregistrées." };
}

/**
 * Publications programmées par d'autres personnes dans un canal qui disparaît (audit du 28/12/2026) : chaque auteur est
 * prévenu et retrouve son texte. À appeler avant la suppression.
 */
async function tellScheduledAuthors(where: { channelId: string } | { channel: { teamId: string } }, actorId: string, why: string) {
  const lost = await db.scheduledMessage.findMany({ where: { sentAt: null, authorId: { not: actorId }, ...where }, include: { channel: { select: { name: true, team: { select: { name: true } } } } } });
  for (const s of lost)
    notifyInfo([s.authorId], {
      title: "Votre publication programmée ne partira pas",
      intro: `Prévue dans ${s.channel?.team.name} › ${s.channel?.name} : ${why}. Voici son texte :`,
      quote: [s.subject, htmlToText(s.html)].filter(Boolean).join("\n"),
      cta: "Ouvrir IsoTeams",
      href: "/teams",
    });
}

export async function deleteChannel(channelId: string) {
  const channel = await db.channel.findUniqueOrThrow({ where: { id: channelId }, include: { team: true } });
  if (channel.isDefault) throw new UserError("Le canal Général ne peut pas être supprimé.");
  const owner = await requireOwner(channel.teamId);
  await assertChannelAccess(channelId, owner.id);
  const files = await db.file.findMany({ where: { channelId }, select: { storageKey: true } });
  await tellScheduledAuthors({ channelId }, owner.id, "le canal a été supprimé");
  await db.channel.delete({ where: { id: channelId } });
  await audit({ actorId: owner.id, action: "channel.delete", targetType: "channel", targetId: channelId, targetName: `${channel.team.name} › ${channel.name}`, before: { files: files.length } });
  await Promise.all(files.map((f) => getStorage().delete(f.storageKey).catch(logStorageError)));
  refreshAll();
  redirect(`/t/${channel.team.slug}/general`);
}

/**
 * Fusionne un canal dans un autre : publications, réponses, réactions et fichiers sont déplacés,
 * l'ancienne adresse redirige vers le canal cible, puis le canal source est supprimé.
 * Propriétaire de l'équipe : fusion dans un canal de la même équipe. Administrateur : vers n'importe quelle équipe.
 */
export async function mergeChannel(sourceId: string, _: FormState, formData: FormData): Promise<FormState> {
  const user = await requireUser();
  const targetId = String(formData.get("targetId") ?? "");
  if (formData.get("confirm") !== "on") return { error: "Cochez la case de confirmation." };
  const [source, target] = await Promise.all([
    db.channel.findUnique({ where: { id: sourceId }, include: { team: true } }),
    db.channel.findUnique({ where: { id: targetId }, include: { team: true } }),
  ]);
  if (!source) return { error: "Ce canal n’existe plus." };
  if (!target) return { error: "Choisissez le canal de destination." };
  if (source.id === target.id) return { error: "Choisissez un autre canal que celui-ci." };
  if (source.isDefault) return { error: "Le canal Général ne peut pas être fusionné dans un autre canal." };
  // Canal privé (lot C6) : pas de fusion, ses membres choisis ne se mélangent pas à un autre canal.
  if (!canMerge(source, target)) return { error: "Un canal privé ne peut pas être fusionné." };
  const isAdmin = user.role === "ADMIN";
  if (!isAdmin) {
    if (source.teamId !== target.teamId) return { error: "Seul un administrateur peut fusionner des canaux de deux équipes différentes." };
    const m = await db.membership.findUnique({ where: { userId_teamId: { userId: user.id, teamId: source.teamId } } });
    if (m?.role !== "OWNER") return { error: "Seuls les propriétaires de l’équipe peuvent fusionner des canaux." };
  }

  // Publications programmées dont l'auteur n'est pas membre de l'équipe d'arrivée : elles ne pourront pas partir.
  const targetMembers = new Set((await db.membership.findMany({ where: { teamId: target.teamId }, select: { userId: true } })).map((m) => m.userId));
  const planned = await db.scheduledMessage.findMany({ where: { channelId: source.id, sentAt: null }, select: { authorId: true, subject: true, html: true } });
  // Un canal exclu des agents IA le reste : la destination, qui reçoit ses messages, est exclue à son tour.
  const mcp = await db.mcpSettings.findUnique({ where: { id: 1 } });
  const wasExcluded = !!mcp && (mcp.excludedChannelIds.includes(source.id) || mcp.excludedTeamIds.includes(source.teamId));
  const nowExcluded = !!mcp && (mcp.excludedChannelIds.includes(target.id) || mcp.excludedTeamIds.includes(target.teamId));
  const follows = await db.channelState.findMany({ where: { channelId: source.id, notifLevel: { in: ["all", "posts"] } }, select: { userId: true, notifLevel: true } });
  await db.$transaction([
    // Les personnes qui suivaient le canal fusionné suivent le canal cible (sans écraser un réglage existant).
    db.channelState.createMany({ data: follows.map((f) => ({ userId: f.userId, channelId: target.id, notifLevel: f.notifLevel, followedAt: new Date() })), skipDuplicates: true }),
    // Les publications gardent la trace de leur canal d'origine (sauf si elles avaient déjà été déplacées).
    db.message.updateMany({ where: { channelId: source.id, parentId: null, movedFrom: null }, data: { movedFrom: source.name } }),
    db.message.updateMany({ where: { channelId: source.id }, data: { channelId: target.id } }),
    db.file.updateMany({ where: { channelId: source.id }, data: { channelId: target.id, teamId: target.teamId } }),
    // Sans ces deux lignes, publications programmées et liens étaient effacés avec le canal (audit du 28/12/2026).
    db.scheduledMessage.updateMany({ where: { channelId: source.id }, data: { channelId: target.id } }),
    db.messageLink.updateMany({ where: { channelId: source.id }, data: { channelId: target.id } }),
    db.message.updateMany({ where: { sourceChannelId: source.id }, data: { sourceChannelId: target.id } }),
    db.chatMessage.updateMany({ where: { sourceChannelId: source.id }, data: { sourceChannelId: target.id } }),
    db.taskCard.updateMany({ where: { sourceChannelId: source.id }, data: { sourceChannelId: target.id } }),
    ...(wasExcluded && !nowExcluded ? [db.mcpSettings.update({ where: { id: 1 }, data: { excludedChannelIds: { push: target.id } } })] : []),
    // Les adresses des canaux déjà fusionnés dans la source suivent vers la cible.
    db.channelAlias.updateMany({ where: { channelId: source.id }, data: { channelId: target.id } }),
    db.channelAlias.upsert({
      where: { teamId_slug: { teamId: source.teamId, slug: source.slug } },
      update: { channelId: target.id },
      create: { teamId: source.teamId, slug: source.slug, channelId: target.id },
    }),
    db.channel.delete({ where: { id: source.id } }),
  ]);
  for (const s of planned)
    if (!targetMembers.has(s.authorId))
      notifyInfo([s.authorId], {
        title: "Votre publication programmée ne partira pas",
        intro: `Le canal ${source.team.name} › ${source.name} a été fusionné dans ${target.team.name} › ${target.name}, une équipe dont vous ne faites pas partie. Voici son texte :`,
        quote: [s.subject, htmlToText(s.html)].filter(Boolean).join("\n"),
        cta: "Ouvrir IsoTeams",
        href: "/teams",
      });
  if (wasExcluded && !nowExcluded) await audit({ actorId: user.id, action: "mcp.exclude", targetType: "channel", targetId: target.id, targetName: `${target.team.name} › ${target.name}`, after: "exclu : a reçu les messages d’un canal exclu" });
  await audit({ actorId: user.id, action: "channel.merge", targetType: "channel", targetId: target.id, targetName: `${target.team.name} › ${target.name}`, before: { source: `${source.team.name} › ${source.name}` } });
  refreshAll();
  redirect(`/t/${target.team.slug}/${target.slug}?fusion=${encodeURIComponent(source.name)}`);
}

/* ---------- Messages ---------- */

export async function postMessage(channelId: string, _: FormState, formData: FormData): Promise<FormState> {
  const user = await requireUser();
  const channel = await db.channel.findUniqueOrThrow({ where: { id: channelId } });
  await requireMember(channel.teamId, user.id);
  await assertChannelAccess(channelId, user.id);
  const content = prepareContent({ html: formData.get("html")?.toString(), body: formData.get("body")?.toString() });
  if ("error" in content) return content;
  const { body, html } = content;
  const parentId = String(formData.get("parentId") ?? "") || null;
  const subject = parentId ? null : String(formData.get("subject") ?? "").trim().slice(0, 200) || null;
  // « Important » : publications uniquement (comme dans Teams), pas les réponses.
  const important = formData.get("important") === "1";
  if (!body && !subject) return { error: "Écrivez d’abord un message." };
  if (parentId) {
    const parent = await db.message.findUnique({ where: { id: parentId } });
    if (!parent || parent.channelId !== channelId || parent.parentId || parent.deletedAt) return { error: "Cette conversation n’existe plus." };
  }
  // Canal modéré : contrôle côté serveur, pas seulement dans l'interface.
  const membership = await db.membership.findUnique({ where: { userId_teamId: { userId: user.id, teamId: channel.teamId } }, select: { role: true } });
  if (!canWrite(channel, membership?.role, !!parentId)) return { error: policyError(!!parentId) };
  // Annonce (publications seulement) : titre, sous-titre, bandeau.
  const ann = parentId ? { kind: "post" as const } : await announcementData(formData, channelId, user.id);
  if ("error" in ann) return { error: ann.error };
  // Objet obligatoire pour une nouvelle publication (une annonce a son titre).
  if (!parentId && ann.kind !== "announcement" && !subject) return { error: SUBJECT_REQUIRED };
  // « À lire et confirmer » : publications seulement.
  const ackRequired = !parentId && formData.get("ack") === "1";
  // Même envoi répété (la réponse s'était perdue) : le message existe déjà, rien à refaire.
  const clientKey = clientKeyOf(formData.get("clientKey"));
  if (clientKey && (await db.message.count({ where: { authorId: user.id, clientKey } }))) return { ok: "sent" };
  const created = await db.message.create({ data: { channelId, authorId: user.id, body, html, parentId, subject, important, ackRequired, clientKey, ...ann } });
  await indexLinks(created);
  notifyChannelMessage(created.id);
  if (ackRequired) notifyAckRequest(created.id);
  // Publier dans plusieurs canaux : copies reliées (réponses séparées).
  if (!parentId) {
    const also = String(formData.get("alsoIn") ?? "").split(",").filter(Boolean);
    if (also.length) await createCrossPosts(created, also, user.id);
  }
  refreshAll();
  return { ok: "sent" };
}

/** Modifie un message ; `html` vient de l'éditeur riche et est nettoyé côté serveur. */
export async function editMessage(messageId: string, html: string, subject?: string, applyToCopies = false): Promise<FormState> {
  const user = await requireUser();
  const msg = await db.message.findUniqueOrThrow({ where: { id: messageId }, include: { poll: { select: { id: true } }, channel: { select: { teamId: true } } } });
  if (msg.authorId !== user.id || msg.deletedAt || msg.kind === "deleted") throw new UserError("Vous ne pouvez modifier que vos propres messages.");
  if (msg.poll) return { error: "Un sondage ne se modifie pas : supprimez-le et créez-en un nouveau." };
  await requireMember(msg.channel.teamId, user.id);
  await assertChannelAccess(msg.channelId, user.id);
  const content = prepareContent({ html });
  if ("error" in content) return content;
  if (!content.body && !subject?.trim() && !msg.subject) return { error: "Le message ne peut pas être vide." };
  // L'objet d'une publication ne peut plus être effacé (objet obligatoire).
  if (subject !== undefined && !subject.trim() && msg.subject && !msg.parentId && msg.kind !== "announcement") return { error: SUBJECT_REQUIRED };
  const data = { ...content, editedAt: new Date(), ...(subject !== undefined && !msg.parentId ? { subject: subject.trim().slice(0, 200) || null } : {}) };
  // Publication dans plusieurs canaux : appliquer aussi aux copies (mêmes auteur et crossPostId).
  const ids = applyToCopies && msg.crossPostId
    ? (await db.message.findMany({ where: { crossPostId: msg.crossPostId, authorId: user.id, deletedAt: null, channel: { ...channelVisibleWhere(user.id), team: { memberships: { some: { userId: user.id } } } } }, select: { id: true } })).map((m) => m.id)
    : [messageId];
  for (const id of ids) {
    const updated = await db.message.update({ where: { id }, data });
    await indexLinks(updated);
    notifyChannelMessage(id, { body: msg.body, html: msg.html }); // seulement les personnes ajoutées par la modification
  }
  refreshAll();
  return { ok: "saved" };
}

/** Suppression annulable : le message disparaît pour tout le monde, son auteur de la suppression peut l'annuler pendant 10 minutes. */
export async function deleteMessage(messageId: string, applyToCopies = false) {
  const user = await requireUser();
  const msg = await db.message.findUniqueOrThrow({ where: { id: messageId }, include: { channel: true } });
  const m = await requireMember(msg.channel.teamId, user.id);
  await assertChannelAccess(msg.channelId, user.id);
  if (msg.authorId !== user.id && m.role !== "OWNER") throw new UserError("Vous ne pouvez pas supprimer ce message.");
  // Même date pour le message et ses copies : « Annuler » ne rétablit que ce qui a été supprimé ensemble.
  const at = new Date();
  if (!msg.deletedAt) await db.message.update({ where: { id: messageId }, data: { deletedAt: at, deletedById: user.id, pinnedAt: null, pinnedById: null } });
  // Copies d'une publication dans plusieurs canaux : seulement celles de l'auteur.
  if (applyToCopies && msg.crossPostId && msg.authorId === user.id)
    await db.message.updateMany({ where: { crossPostId: msg.crossPostId, authorId: user.id, deletedAt: null, id: { not: messageId } }, data: { deletedAt: at, deletedById: user.id, pinnedAt: null, pinnedById: null } });
  await purgeDeleted();
  refreshAll();
}

export async function undoDeleteMessage(messageId: string) {
  const user = await requireUser();
  const msg = await db.message.findUnique({ where: { id: messageId }, select: { crossPostId: true, deletedAt: true, channelId: true, channel: { select: { teamId: true } } } });
  if (!msg) throw new UserError("Le délai d’annulation est dépassé.");
  // Droits relus : une personne retirée entre-temps ne fait plus rien réapparaître.
  await requireMember(msg.channel.teamId, user.id);
  await assertChannelAccess(msg.channelId, user.id);
  const res = await db.message.updateMany({
    where: { id: messageId, deletedById: user.id, deletedAt: { gt: undoDeadline() } },
    data: { deletedAt: null, deletedById: null },
  });
  if (res.count === 0) throw new UserError("Le délai d’annulation est dépassé.");
  // Copies supprimées au même instant (publication dans plusieurs canaux).
  if (msg.crossPostId && msg.deletedAt)
    await db.message.updateMany({ where: { crossPostId: msg.crossPostId, deletedById: user.id, deletedAt: msg.deletedAt }, data: { deletedAt: null, deletedById: null } });
  refreshAll();
}

/** Épingle une publication en haut du canal (membres de l'équipe). */
export async function pinMessage(messageId: string, pin: boolean) {
  const user = await requireUser();
  const msg = await db.message.findUniqueOrThrow({ where: { id: messageId }, include: { channel: true } });
  await requireMember(msg.channel.teamId, user.id);
  await assertChannelAccess(msg.channelId, user.id);
  if (msg.parentId || msg.deletedAt || msg.kind === "deleted") throw new UserError("Seules les publications peuvent être épinglées.");
  if (pin && !msg.pinnedAt && (await db.message.count({ where: { channelId: msg.channelId, pinnedAt: { not: null }, deletedAt: null } })) >= MAX_PINS)
    throw new UserError(`${MAX_PINS} éléments épinglés au maximum. Désépinglez-en un d’abord.`);
  await db.message.update({ where: { id: messageId }, data: pin ? { pinnedAt: new Date(), pinnedById: user.id } : { pinnedAt: null, pinnedById: null } });
  refreshAll();
}

export async function toggleReaction(messageId: string, emoji: string) {
  const user = await requireUser();
  if (!isKnownEmoji(emoji)) throw new UserError("Réaction inconnue.");
  const msg = await db.message.findUniqueOrThrow({ where: { id: messageId, deletedAt: null }, include: { channel: true } });
  await requireMember(msg.channel.teamId, user.id);
  await assertChannelAccess(msg.channelId, user.id);
  if (msg.kind === "deleted") return;
  // Une seule réaction par personne et par message, comme dans Teams : la nouvelle remplace l'ancienne.
  // Verrou : deux clics très rapprochés ne se marchent pas dessus (audit du 28/12/2026).
  await withLock(`reaction:${messageId}:${user.id}`, async (tx) => {
    const had = await tx.reaction.findFirst({ where: { messageId, userId: user.id, emoji }, select: { id: true } });
    await tx.reaction.deleteMany({ where: { messageId, userId: user.id } });
    if (!had) await tx.reaction.create({ data: { messageId, userId: user.id, emoji } });
  });
  refreshAll();
}

/* ---------- Files ---------- */

export async function deleteFile(fileId: string) {
  const user = await requireUser();
  const file = await db.file.findUniqueOrThrow({ where: { id: fileId } });
  const m = await requireMember(file.teamId, user.id);
  await assertChannelAccess(file.channelId, user.id);
  if (file.uploaderId !== user.id && m.role !== "OWNER") throw new UserError("Seul l’auteur du dépôt ou un propriétaire peut supprimer ce fichier.");
  await db.file.delete({ where: { id: fileId } });
  await getStorage().delete(file.storageKey).catch(logStorageError);
  refreshAll();
}

/* ---------- Conversations (chat) ---------- */

function directKey(a: string, b: string) {
  return [a, b].sort().join(":");
}

/** Démarre une conversation (ou rouvre le 1:1 existant) et y poste le premier message. */
/**
 * Trouve ou crée la conversation avec ces personnes, sans envoyer de message : conversation à deux (ou avec
 * soi-même) unique, sinon nouveau groupe. Utilisé par « Nouveau message », qui envoie ensuite par les mêmes
 * chemins qu'une conversation existante (texte, pièces jointes, message planifié).
 */
export async function openConversation(userIds: string[], titleInput?: string | null, reuseId?: string | null): Promise<{ error?: string; conversationId?: string }> {
  const user = await requireUser();
  const ids = [...new Set(userIds.map(String).filter((id) => id && id !== user.id))].slice(0, 20);
  const title = String(titleInput ?? "").trim().slice(0, 80) || null;
  const toSelf = ids.length === 0 && userIds.map(String).includes(user.id);
  if (ids.length === 0 && !toSelf) return { error: "Ajoutez au moins une personne." };
  const found = await db.user.count({ where: { id: { in: ids }, active: true } });
  if (found !== ids.length) return { error: "Une des personnes choisies n’a plus de compte actif." };
  if (toSelf || (ids.length === 1 && !title)) {
    const other = toSelf ? user.id : ids[0];
    const key = directKey(user.id, other);
    const conv = await db.conversation.upsert({
      where: { directKey: key },
      update: {},
      create: { directKey: key, members: { create: other === user.id ? [{ userId: user.id }] : [{ userId: user.id }, { userId: other }] } },
    });
    // Conversation masquée par moi : elle réapparaît dans ma liste.
    await db.conversationMember.updateMany({ where: { conversationId: conv.id, userId: user.id, hiddenAt: { not: null } }, data: { hiddenAt: null } });
    return { conversationId: conv.id };
  }
  // Nouvel essai après un premier envoi raté : le groupe vide déjà créé est repris au lieu d'en créer un second.
  if (typeof reuseId === "string") {
    const mine = await db.conversation.findFirst({ where: { id: reuseId, isGroup: true, title, members: { some: { userId: user.id } }, messages: { none: {} } }, select: { id: true, members: { select: { userId: true } } } });
    const same = mine && mine.members.length === ids.length + 1 && ids.every((id) => mine.members.some((m) => m.userId === id));
    if (same) return { conversationId: mine.id };
  }
  const conv = await db.conversation.create({
    data: { isGroup: true, title, members: { create: [user.id, ...ids].map((userId) => ({ userId })) } },
  });
  refreshAll();
  return { conversationId: conv.id };
}

/** « Envoyer un message rapide » depuis la carte de profil : conversation à deux (créée au besoin). */
export async function sendQuickMessage(toUserId: string, text: string): Promise<FormState & { conversationId?: string }> {
  const user = await requireUser();
  const body = text.trim().slice(0, 4000);
  if (!body) return { error: "Écrivez d’abord un message." };
  const to = await db.user.findFirst({ where: { id: toUserId, active: true }, select: { id: true } });
  if (!to) return { error: "Cette personne n’est plus disponible." };
  const key = directKey(user.id, to.id);
  const conv = await db.conversation.upsert({
    where: { directKey: key },
    update: {},
    create: { directKey: key, members: { create: to.id === user.id ? [{ userId: user.id }] : [{ userId: user.id }, { userId: to.id }] } },
  });
  const esc = body.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  // La conversation n'est pas affichée : les messages reçus et jamais vus restent non lus (audit du 28/12/2026).
  const res = await postChat(user, conv.id, `<p>${esc}</p>`, { seen: false });
  return { ...res, conversationId: conv.id };
}

export async function sendChatMessage(conversationId: string, html: string, important = false, clientKey?: string): Promise<FormState> {
  return postChat(await requireUser(), conversationId, html, { important, clientKey: clientKeyOf(clientKey), seen: true });
}

async function postChat(user: { id: string }, conversationId: string, html: string, { important = false, clientKey = null, seen }: { important?: boolean; clientKey?: string | null; seen: boolean }): Promise<FormState> {
  await requireConversationMember(conversationId, user.id);
  await assertConversationWritable(conversationId);
  const content = prepareContent({ html });
  if ("error" in content) return content;
  if (!content.body) return { error: "Écrivez d’abord un message." };
  if (clientKey && (await db.chatMessage.count({ where: { authorId: user.id, clientKey } }))) return { ok: "sent" };
  const now = new Date();
  const [created] = await db.$transaction([
    db.chatMessage.create({ data: { conversationId, authorId: user.id, ...content, important: !!important, createdAt: now, clientKey } }),
    db.conversation.update({ where: { id: conversationId }, data: { lastMessageAt: now } }),
    db.conversationMember.update({ where: { conversationId_userId: { conversationId, userId: user.id } }, data: { ...(seen ? { lastReadAt: now, seenAt: now, markedUnread: false } : {}), typingAt: null } }),
  ]);
  notifyChatMessage(conversationId, user.id, created, !!important);
  refreshAll();
  return { ok: "sent" };
}

export async function editChatMessage(messageId: string, html: string): Promise<FormState> {
  const user = await requireUser();
  const msg = await db.chatMessage.findUniqueOrThrow({ where: { id: messageId }, include: { poll: { select: { id: true } } } });
  if (msg.authorId !== user.id || msg.deletedAt) throw new UserError("Vous ne pouvez modifier que vos propres messages.");
  if (msg.poll) return { error: "Un sondage ne se modifie pas : supprimez-le et créez-en un nouveau." };
  await requireChatMessageAccess(msg, user.id);
  const content = prepareContent({ html });
  if ("error" in content) return content;
  // Le texte d'un message avec pièce jointe peut être retiré : les fichiers restent.
  if (!content.body) return { error: "Le message ne peut pas être vide." };
  await db.chatMessage.update({ where: { id: messageId }, data: { ...content, editedAt: new Date() } });
  refreshAll();
  return { ok: "saved" };
}

export async function deleteChatMessage(messageId: string) {
  const user = await requireUser();
  const msg = await db.chatMessage.findUniqueOrThrow({ where: { id: messageId } });
  if (msg.authorId !== user.id) throw new UserError("Vous ne pouvez supprimer que vos propres messages.");
  await requireConversationMember(msg.conversationId, user.id);
  if (!msg.deletedAt) await db.chatMessage.update({ where: { id: messageId }, data: { deletedAt: new Date(), deletedById: user.id, pinnedAt: null, pinnedById: null } });
  await purgeDeleted();
  refreshAll();
}

export async function undoDeleteChatMessage(messageId: string) {
  const user = await requireUser();
  const msg = await db.chatMessage.findUnique({ where: { id: messageId }, select: { conversationId: true } });
  if (!msg) throw new UserError("Le délai d’annulation est dépassé.");
  await requireConversationMember(msg.conversationId, user.id);
  const res = await db.chatMessage.updateMany({
    where: { id: messageId, deletedById: user.id, deletedAt: { gt: undoDeadline() } },
    data: { deletedAt: null, deletedById: null },
  });
  if (res.count === 0) throw new UserError("Le délai d’annulation est dépassé.");
  refreshAll();
}

/** Épingle un message en haut de la conversation (tous les participants). */
export async function pinChatMessage(messageId: string, pin: boolean) {
  const user = await requireUser();
  const msg = await db.chatMessage.findUniqueOrThrow({ where: { id: messageId } });
  await requireChatMessageAccess(msg, user.id);
  if (msg.deletedAt) throw new UserError("Ce message a été supprimé.");
  if (pin && !msg.pinnedAt && (await db.chatMessage.count({ where: { conversationId: msg.conversationId, pinnedAt: { not: null }, deletedAt: null } })) >= MAX_PINS)
    throw new UserError(`${MAX_PINS} éléments épinglés au maximum. Désépinglez-en un d’abord.`);
  await db.chatMessage.update({ where: { id: messageId }, data: pin ? { pinnedAt: new Date(), pinnedById: user.id } : { pinnedAt: null, pinnedById: null } });
  refreshAll();
}

export async function toggleChatReaction(messageId: string, emoji: string) {
  const user = await requireUser();
  if (!isKnownEmoji(emoji)) throw new UserError("Réaction inconnue.");
  const msg = await db.chatMessage.findUniqueOrThrow({ where: { id: messageId, deletedAt: null } });
  await requireChatMessageAccess(msg, user.id);
  await withLock(`reaction:${messageId}:${user.id}`, async (tx) => {
    const had = await tx.chatReaction.findFirst({ where: { messageId, userId: user.id, emoji }, select: { id: true } });
    await tx.chatReaction.deleteMany({ where: { messageId, userId: user.id } });
    if (!had) await tx.chatReaction.create({ data: { messageId, userId: user.id, emoji } });
  });
  refreshAll();
}

/** Marque la conversation comme lue jusqu'au dernier message affiché (et alimente les confirmations de lecture). */
export async function markConversationRead(conversationId: string, until?: string | null) {
  if (await readConversation(conversationId, until)) refreshAll();
}

/** Message arrivé dans la conversation affichée jusqu'à sa fin : lue, et page relue, en une seule demande (voir LiveRefresh). */
export async function readAndRefresh(conversationId: string) {
  await readConversation(conversationId);
  refreshAll();
}

async function readConversation(conversationId: string, until?: string | null) {
  const user = await requireUser();
  const m = await db.conversationMember.findUnique({ where: { conversationId_userId: { conversationId, userId: user.id } } });
  if (!m) return false;
  // Page ancienne de l'historique (audit du 28/12/2026) : les messages plus récents, pas affichés, restent non lus.
  const limit = until ? new Date(until) : null;
  const last = await db.chatMessage.findFirst({ where: { conversationId, deletedAt: null, ...(limit && !Number.isNaN(limit.getTime()) ? { createdAt: { lte: limit } } : {}) }, orderBy: { createdAt: "desc" }, select: { createdAt: true } });
  const upTo = last && last.createdAt > m.lastReadAt ? last.createdAt : null;
  if (!upTo && !m.markedUnread && (!last || last.createdAt <= m.seenAt)) return false;
  await db.conversationMember.update({
    where: { id: m.id },
    data: {
      markedUnread: false,
      ...(upTo ? { lastReadAt: upTo } : {}),
      ...(last && last.createdAt > m.seenAt ? { seenAt: last.createdAt } : {}),
    },
  });
  return true;
}

/**
 * « Marquer comme non lu » : à partir d'un message précis, ou pour toute la conversation
 * (dernier message reçu, ou simple marque si on n'a rien reçu). Les confirmations de lecture ne reculent pas.
 */
export async function markConversationUnread(conversationId: string, messageId?: string) {
  const user = await requireUser();
  const m = await requireConversationMember(conversationId, user.id);
  const from = messageId
    ? await db.chatMessage.findFirst({ where: { id: messageId, conversationId, deletedAt: null, ...(m.historyFrom ? { createdAt: { gte: m.historyFrom } } : {}) } })
    : await db.chatMessage.findFirst({ where: { conversationId, deletedAt: null, kind: "message", authorId: { not: user.id } }, orderBy: { createdAt: "desc" } });
  await db.conversationMember.update({
    where: { id: m.id },
    // Message d'autrui : non lu à partir de lui. Mon propre message (lot D2) : même position de lecture, plus la marque « non lu ».
    data: from ? { lastReadAt: new Date(from.createdAt.getTime() - 1), markedUnread: from.authorId === user.id } : { markedUnread: true },
  });
  refreshAll();
}

export async function markAllConversationsRead() {
  const user = await requireUser();
  const now = new Date();
  await db.conversationMember.updateMany({ where: { userId: user.id }, data: { lastReadAt: now, markedUnread: false } });
  refreshAll();
}

/* ---------- Enregistrés ---------- */

export async function toggleSaved(kind: "message" | "chat", id: string) {
  const user = await requireUser();
  if (kind === "message") {
    const msg = await db.message.findUniqueOrThrow({ where: { id, deletedAt: null }, include: { channel: { include: { team: true } } } });
    const member = await db.membership.findUnique({ where: { userId_teamId: { userId: user.id, teamId: msg.channel.teamId } } });
    if (!member && msg.channel.team.visibility === "PRIVATE") throw new UserError("Message introuvable.");
    await assertChannelAccess(msg.channelId, user.id); // canal privé (lot C6)
    const existing = await db.savedItem.findUnique({ where: { userId_messageId: { userId: user.id, messageId: id } } });
    if (existing) await db.savedItem.delete({ where: { id: existing.id } });
    else await db.savedItem.create({ data: { userId: user.id, messageId: id } });
  } else {
    const msg = await db.chatMessage.findUniqueOrThrow({ where: { id, deletedAt: null } });
    await requireChatMessageAccess(msg, user.id);
    const existing = await db.savedItem.findUnique({ where: { userId_chatMessageId: { userId: user.id, chatMessageId: id } } });
    if (existing) await db.savedItem.delete({ where: { id: existing.id } });
    else await db.savedItem.create({ data: { userId: user.id, chatMessageId: id } });
  }
  refreshAll();
}

/* ---------- Activité : lu / non lu ---------- */

// Préfixes de lib/activity.ts : m, r, x, p, t, cm, cx, rp (rappels) et a (à lire et confirmer). Contrôlé par tests/activite.test.ts.
const ACTIVITY_KEY_RE = /^(?:[mrxpta]|c[mx]|rp)-[a-z0-9]{6,40}$/;

export async function setActivityRead(keys: string[], read: boolean) {
  const user = await requireUser();
  const valid = [...new Set(keys)].filter((k) => ACTIVITY_KEY_RE.test(k)).slice(0, 200);
  if (valid.length === 0) return;
  await db.$transaction(
    valid.map((key) =>
      db.activityState.upsert({ where: { userId_key: { userId: user.id, key } }, create: { userId: user.id, key, read }, update: { read } }),
    ),
  );
  refreshAll();
}

export async function markAllActivityRead() {
  const user = await requireUser();
  await db.$transaction([
    db.user.update({ where: { id: user.id }, data: { activityReadAt: new Date() } }),
    // Les notifications retirées de la liste le restent.
    db.activityState.deleteMany({ where: { userId: user.id, dismissed: false } }),
  ]);
  refreshAll();
}

/** « Supprimer » une notification : la retire de ma liste Activité (lot D2). */
export async function dismissActivity(keys: string[]) {
  const user = await requireUser();
  const valid = [...new Set(keys)].filter((k) => ACTIVITY_KEY_RE.test(k)).slice(0, 200);
  if (valid.length === 0) return;
  await db.$transaction(
    valid.map((key) =>
      db.activityState.upsert({ where: { userId_key: { userId: user.id, key } }, create: { userId: user.id, key, read: true, dismissed: true }, update: { read: true, dismissed: true } }),
    ),
  );
  refreshAll();
}

/** « Annuler » après la suppression d'une notification : elle revient dans la liste, lue. */
export async function restoreActivity(keys: string[]) {
  const user = await requireUser();
  const valid = [...new Set(keys)].filter((k) => ACTIVITY_KEY_RE.test(k)).slice(0, 200);
  if (valid.length === 0) return;
  await db.activityState.updateMany({ where: { userId: user.id, key: { in: valid } }, data: { dismissed: false } });
  refreshAll();
}

/* ---------- Statut ---------- */

export async function saveStatus(_: FormState, formData: FormData): Promise<FormState> {
  const user = await requireUser();
  const message = String(formData.get("statusMessage") ?? "").trim().slice(0, 120) || null;
  const duration = String(formData.get("duration") ?? "never");
  const location = String(formData.get("workLocation") ?? "");
  await db.user.update({
    where: { id: user.id },
    data: {
      statusMessage: message,
      statusExpiresAt: message ? statusExpiry(duration) : null,
      statusShowOnWrite: formData.get("showOnWrite") === "1",
      workLocation: location in WORK_LOCATIONS ? location : null,
      workLocationDay: location in WORK_LOCATIONS ? parisDay() : null,
    },
  });
  refreshAll();
  return { ok: "Statut enregistré." };
}

export async function renameConversation(conversationId: string, _: FormState, formData: FormData): Promise<FormState> {
  const user = await requireUser();
  await requireConversationMember(conversationId, user.id);
  const conv = await db.conversation.findUniqueOrThrow({ where: { id: conversationId } });
  if (!conv.isGroup) return { error: "Seules les conversations de groupe peuvent être nommées." };
  const title = String(formData.get("title") ?? "").trim().slice(0, 80) || null;
  await db.conversation.update({ where: { id: conversationId }, data: { title } });
  if (title !== conv.title) await systemMessage(conversationId, user.id, title ? `${user.name} a renommé le groupe en « ${title} »` : `${user.name} a retiré le nom du groupe`);
  refreshAll();
  return { ok: "Nom enregistré." };
}

export async function addConversationMembers(conversationId: string, _: FormState, formData: FormData): Promise<FormState> {
  const user = await requireUser();
  await requireConversationMember(conversationId, user.id);
  const conv = await db.conversation.findUniqueOrThrow({ where: { id: conversationId }, include: { members: true } });
  const current = new Set(conv.members.map((m) => m.userId));
  const ids = [...new Set(formData.getAll("userIds").map(String))].filter((id) => id && !current.has(id));
  if (ids.length === 0) return { error: "Choisissez au moins une nouvelle personne." };
  if ((await db.user.count({ where: { id: { in: ids }, active: true } })) !== ids.length) return { error: "Une des personnes choisies n’a plus de compte actif." };
  if (!conv.isGroup) {
    // Ajouter quelqu'un à un 1:1 crée un nouveau groupe, comme dans la plupart des messageries.
    const group = await db.conversation.create({
      data: { isGroup: true, members: { create: [...current, ...ids].map((userId) => ({ userId })) } },
    });
    notifyGroupAdded(ids, group.id, user.id);
    refreshAll();
    redirect(`/conversations/${group.id}`);
  }
  // Historique partagé : tout (défaut), aucun, ou les N derniers jours ; la lecture, la recherche et les épinglés le respectent.
  const history = String(formData.get("history") ?? "all");
  const days = { "1": 1, "7": 7, "30": 30 }[history];
  let historyFrom = history === "none" ? new Date() : days ? new Date(Date.now() - days * 86400_000) : null;
  // On ne partage pas plus d'historique qu'on n'en voit soi-même (audit du 28/12/2026).
  const mine = conv.members.find((m) => m.userId === user.id)?.historyFrom ?? null;
  if (mine && (!historyFrom || historyFrom < mine)) historyFrom = mine;
  await db.conversationMember.createMany({ data: ids.map((userId) => ({ conversationId, userId, historyFrom })), skipDuplicates: true });
  const added = await db.user.findMany({ where: { id: { in: ids } }, select: { name: true }, orderBy: { name: "asc" } });
  const shared = history === "none" ? " sans partager l’historique" : days ? ` et a partagé l’historique des ${days === 1 ? "dernières 24 heures" : `${days} derniers jours`}` : "";
  await systemMessage(conversationId, user.id, `${user.name} a ajouté ${namesList(added.map((a) => a.name))}${shared}`);
  notifyGroupAdded(ids, conversationId, user.id);
  refreshAll();
  return { ok: "Personnes ajoutées." };
}

export async function leaveConversation(conversationId: string) {
  const user = await requireUser();
  const m = await requireConversationMember(conversationId, user.id);
  const conv = await db.conversation.findUniqueOrThrow({ where: { id: conversationId } });
  if (!conv.isGroup) throw new UserError("On ne peut pas quitter une conversation à deux.");
  await db.conversationMember.delete({ where: { id: m.id } });
  if ((await db.conversationMember.count({ where: { conversationId } })) === 0) await db.conversation.delete({ where: { id: conversationId } });
  else await systemMessage(conversationId, user.id, `${user.name} a quitté la conversation`);
  refreshAll();
  redirect("/conversations");
}

/* ---------- Canal privé : membres (lot C6) ---------- */

/** Gère les membres d'un canal privé : propriétaire du canal ou propriétaire de l'équipe qui en est membre. */
async function requirePrivateChannelManager(channelId: string) {
  const user = await requireUser();
  const channel = await db.channel.findUniqueOrThrow({ where: { id: channelId }, include: { channelMembers: { where: { userId: user.id } } } });
  if (channel.visibility !== "private") throw new UserError("Ce canal n’est pas privé.");
  const m = await requireMember(channel.teamId, user.id);
  const cm = channel.channelMembers[0];
  if (!cm || (cm.role !== "owner" && m.role !== "OWNER")) throw new UserError("Seuls les propriétaires du canal peuvent gérer ses membres.");
  return { user, channel };
}

export async function addChannelMembers(channelId: string, _: FormState, formData: FormData): Promise<FormState> {
  const { channel } = await requirePrivateChannelManager(channelId);
  const ids = formData.getAll("members").map(String);
  const valid = (await db.membership.findMany({ where: { teamId: channel.teamId, userId: { in: ids } }, select: { userId: true } })).map((m) => m.userId);
  if (!valid.length) return { error: "Choisissez au moins une personne de l’équipe." };
  await db.channelMember.createMany({ data: valid.map((userId) => ({ channelId, userId })), skipDuplicates: true });
  refreshAll();
  return { ok: valid.length > 1 ? `${valid.length} personnes ajoutées.` : "Personne ajoutée." };
}

export async function removeChannelMember(channelId: string, userId: string) {
  const { user } = await requirePrivateChannelManager(channelId);
  const others = await db.channelMember.count({ where: { channelId, role: "owner", userId: { not: userId }, user: { active: true } } });
  const target = await db.channelMember.findUnique({ where: { channelId_userId: { channelId, userId } } });
  if (!target) return;
  if (target.role === "owner" && others === 0) throw new UserError("Nommez un autre propriétaire du canal avant.");
  await db.channelMember.delete({ where: { channelId_userId: { channelId, userId } } });
  await forgetChannelsFor(userId, { channelId });
  void user;
  refreshAll();
}

export async function setChannelMemberRole(channelId: string, userId: string, role: "owner" | "member") {
  await requirePrivateChannelManager(channelId);
  if (role !== "owner" && role !== "member") throw new UserError("Rôle inconnu.");
  if (role === "member" && (await db.channelMember.count({ where: { channelId, role: "owner", userId: { not: userId }, user: { active: true } } })) === 0) {
    const t = await db.channelMember.findUnique({ where: { channelId_userId: { channelId, userId } } });
    if (t?.role === "owner") throw new UserError("Le canal doit garder au moins un propriétaire.");
  }
  // Personne qui n'est plus membre du canal (audit du 23/12/2026) : message clair au lieu d'une erreur de la base.
  const r = await db.channelMember.updateMany({ where: { channelId, userId }, data: { role } });
  if (r.count === 0) throw new UserError("Cette personne ne fait plus partie du canal.");
  refreshAll();
}

/** Quitter un canal privé (le dernier propriétaire doit d'abord en nommer un autre). */
export async function leaveChannel(channelId: string) {
  const user = await requireUser();
  const cm = await db.channelMember.findUnique({ where: { channelId_userId: { channelId, userId: user.id } }, include: { channel: { include: { team: true } } } });
  if (!cm) return;
  if (cm.role === "owner" && (await db.channelMember.count({ where: { channelId, role: "owner", userId: { not: user.id }, user: { active: true } } })) === 0) throw new UserError("Nommez un autre propriétaire du canal avant de le quitter.");
  await db.channelMember.delete({ where: { channelId_userId: { channelId, userId: user.id } } });
  await forgetChannelsFor(user.id, { channelId });
  refreshAll();
  redirect(`/t/${cm.channel.team.slug}/general`);
}
