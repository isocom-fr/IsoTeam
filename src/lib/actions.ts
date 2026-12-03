"use server";

import bcrypt from "bcryptjs";
import { AuthError } from "next-auth";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { signIn, signOut } from "@/auth";
import { db } from "@/lib/db";
import { requireMember, requireUser } from "@/lib/session";
import { getStorage } from "@/lib/storage";
import { REACTIONS, slugify, TEAM_COLORS } from "@/lib/utils";

export type FormState = { error?: string; ok?: string } | undefined;

const AVATAR_COLORS = ["#0E5E5A", "#C2522D", "#4B4FB8", "#9A6B12", "#7A3E8C", "#2F7D3B", "#B03A5B"];

function refreshAll() {
  revalidatePath("/", "layout");
}

function safeNext(next: FormDataEntryValue | null) {
  const v = typeof next === "string" ? next : "";
  return v.startsWith("/") && !v.startsWith("//") ? v : "/teams";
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
  const parsed = signupSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const { name, email, password } = parsed.data;
  if (await db.user.findUnique({ where: { email } })) return { error: "Un compte existe déjà avec cette adresse." };
  await db.user.create({
    data: {
      name,
      email,
      passwordHash: await bcrypt.hash(password, 10),
      avatarColor: AVATAR_COLORS[Math.floor(Math.random() * AVATAR_COLORS.length)],
    },
  });
  await signIn("credentials", { email, password, redirectTo: "/teams" });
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
  visibility: z.enum(["PUBLIC", "PRIVATE"]).default("PUBLIC"),
});

export async function createTeam(_: FormState, formData: FormData): Promise<FormState> {
  const user = await requireUser();
  const parsed = teamSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const slug = await uniqueTeamSlug(parsed.data.name);
  await db.team.create({
    data: {
      ...parsed.data,
      slug,
      color: TEAM_COLORS[Math.floor(Math.random() * TEAM_COLORS.length)],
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
  if (m.role !== "OWNER") throw new Error("Seuls les propriétaires de l’équipe peuvent faire cela.");
  return user;
}

export async function updateTeam(teamId: string, _: FormState, formData: FormData): Promise<FormState> {
  await requireOwner(teamId);
  const parsed = teamSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  await db.team.update({ where: { id: teamId }, data: parsed.data });
  refreshAll();
  return { ok: "Modifications enregistrées." };
}

export async function deleteTeam(teamId: string) {
  await requireOwner(teamId);
  const files = await db.file.findMany({ where: { teamId }, select: { storageKey: true } });
  await db.team.delete({ where: { id: teamId } });
  await Promise.all(files.map((f) => getStorage().delete(f.storageKey).catch(() => {})));
  refreshAll();
  redirect("/teams");
}

export async function joinTeam(teamId: string) {
  const user = await requireUser();
  const team = await db.team.findUniqueOrThrow({ where: { id: teamId } });
  if (team.visibility !== "PUBLIC") throw new Error("Cette équipe est privée.");
  await db.membership.upsert({
    where: { userId_teamId: { userId: user.id, teamId } },
    create: { userId: user.id, teamId },
    update: {},
  });
  refreshAll();
  redirect(`/t/${team.slug}/general`);
}

export async function leaveTeam(teamId: string) {
  const user = await requireUser();
  const m = await requireMember(teamId, user.id);
  if (m.role === "OWNER") {
    const owners = await db.membership.count({ where: { teamId, role: "OWNER" } });
    if (owners <= 1) throw new Error("Nommez un autre propriétaire avant de quitter l’équipe.");
  }
  await db.membership.delete({ where: { id: m.id } });
  refreshAll();
  redirect("/teams");
}

export async function addMember(teamId: string, _: FormState, formData: FormData): Promise<FormState> {
  await requireOwner(teamId);
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const target = await db.user.findUnique({ where: { email } });
  if (!target) return { error: "Aucun compte IsoTeams n’existe avec cette adresse." };
  const exists = await db.membership.findUnique({ where: { userId_teamId: { userId: target.id, teamId } } });
  if (exists) return { error: `${target.name} fait déjà partie de l’équipe.` };
  await db.membership.create({ data: { userId: target.id, teamId } });
  refreshAll();
  return { ok: `${target.name} ajouté(e) à l’équipe.` };
}

export async function setMemberRole(membershipId: string, role: "OWNER" | "MEMBER") {
  const m = await db.membership.findUniqueOrThrow({ where: { id: membershipId } });
  await requireOwner(m.teamId);
  if (role === "MEMBER" && m.role === "OWNER") {
    const owners = await db.membership.count({ where: { teamId: m.teamId, role: "OWNER" } });
    if (owners <= 1) throw new Error("Une équipe doit garder au moins un propriétaire.");
  }
  await db.membership.update({ where: { id: membershipId }, data: { role } });
  refreshAll();
}

export async function removeMember(membershipId: string) {
  const m = await db.membership.findUniqueOrThrow({ where: { id: membershipId } });
  const user = await requireOwner(m.teamId);
  if (m.userId === user.id) throw new Error("Utilisez « Quitter l’équipe » pour vous retirer.");
  await db.membership.delete({ where: { id: membershipId } });
  refreshAll();
}

/* ---------- Channels ---------- */

const channelSchema = z.object({
  name: z.string().trim().min(2, "Donnez un nom au canal.").max(40),
  description: z.string().trim().max(200).optional(),
});

export async function createChannel(teamId: string, _: FormState, formData: FormData): Promise<FormState> {
  const user = await requireUser();
  await requireMember(teamId, user.id);
  const parsed = channelSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const RESERVED = ["files", "settings", "new-channel"];
  const base = RESERVED.includes(slugify(parsed.data.name)) ? `${slugify(parsed.data.name)}-channel` : slugify(parsed.data.name);
  let slug = base;
  for (let i = 2; await db.channel.findUnique({ where: { teamId_slug: { teamId, slug } } }); i++) slug = `${base}-${i}`;
  const channel = await db.channel.create({ data: { ...parsed.data, slug, teamId }, include: { team: true } });
  refreshAll();
  redirect(`/t/${channel.team.slug}/${channel.slug}`);
}

export async function updateChannel(channelId: string, _: FormState, formData: FormData): Promise<FormState> {
  const channel = await db.channel.findUniqueOrThrow({ where: { id: channelId } });
  const user = await requireUser();
  await requireMember(channel.teamId, user.id);
  const parsed = channelSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  await db.channel.update({ where: { id: channelId }, data: parsed.data });
  refreshAll();
  return { ok: "Modifications enregistrées." };
}

export async function deleteChannel(channelId: string) {
  const channel = await db.channel.findUniqueOrThrow({ where: { id: channelId }, include: { team: true } });
  if (channel.isDefault) throw new Error("Le canal Général ne peut pas être supprimé.");
  await requireOwner(channel.teamId);
  const files = await db.file.findMany({ where: { channelId }, select: { storageKey: true } });
  await db.channel.delete({ where: { id: channelId } });
  await Promise.all(files.map((f) => getStorage().delete(f.storageKey).catch(() => {})));
  refreshAll();
  redirect(`/t/${channel.team.slug}/general`);
}

/* ---------- Messages ---------- */

export async function postMessage(channelId: string, _: FormState, formData: FormData): Promise<FormState> {
  const user = await requireUser();
  const channel = await db.channel.findUniqueOrThrow({ where: { id: channelId } });
  await requireMember(channel.teamId, user.id);
  const body = String(formData.get("body") ?? "").trim();
  const parentId = String(formData.get("parentId") ?? "") || null;
  const subject = parentId ? null : String(formData.get("subject") ?? "").trim().slice(0, 200) || null;
  if (!body && !subject) return { error: "Écrivez d’abord un message." };
  if (body.length > 4000) return { error: "4 000 caractères maximum." };
  if (parentId) {
    const parent = await db.message.findUnique({ where: { id: parentId } });
    if (!parent || parent.channelId !== channelId || parent.parentId) return { error: "Cette conversation n’existe plus." };
  }
  await db.message.create({ data: { channelId, authorId: user.id, body, parentId, subject } });
  refreshAll();
  return { ok: "sent" };
}

export async function editMessage(messageId: string, body: string, subject?: string) {
  const user = await requireUser();
  const msg = await db.message.findUniqueOrThrow({ where: { id: messageId } });
  if (msg.authorId !== user.id) throw new Error("Vous ne pouvez modifier que vos propres messages.");
  const text = body.trim();
  if (!text && !subject?.trim()) throw new Error("Le message ne peut pas être vide.");
  await db.message.update({
    where: { id: messageId },
    data: { body: text.slice(0, 4000), editedAt: new Date(), ...(subject !== undefined && !msg.parentId ? { subject: subject.trim().slice(0, 200) || null } : {}) },
  });
  refreshAll();
}

export async function deleteMessage(messageId: string) {
  const user = await requireUser();
  const msg = await db.message.findUniqueOrThrow({ where: { id: messageId }, include: { channel: true } });
  const m = await requireMember(msg.channel.teamId, user.id);
  if (msg.authorId !== user.id && m.role !== "OWNER") throw new Error("Vous ne pouvez pas supprimer ce message.");
  await db.message.delete({ where: { id: messageId } });
  refreshAll();
}

export async function toggleReaction(messageId: string, emoji: string) {
  const user = await requireUser();
  if (!(REACTIONS as readonly string[]).includes(emoji)) throw new Error("Réaction inconnue.");
  const msg = await db.message.findUniqueOrThrow({ where: { id: messageId }, include: { channel: true } });
  await requireMember(msg.channel.teamId, user.id);
  const key = { messageId_userId_emoji: { messageId, userId: user.id, emoji } };
  const existing = await db.reaction.findUnique({ where: key });
  if (existing) await db.reaction.delete({ where: { id: existing.id } });
  else await db.reaction.create({ data: { messageId, userId: user.id, emoji } });
  refreshAll();
}

/* ---------- Files ---------- */

export async function deleteFile(fileId: string) {
  const user = await requireUser();
  const file = await db.file.findUniqueOrThrow({ where: { id: fileId } });
  const m = await requireMember(file.teamId, user.id);
  if (file.uploaderId !== user.id && m.role !== "OWNER") throw new Error("Seul l’auteur du dépôt ou un propriétaire peut supprimer ce fichier.");
  await db.file.delete({ where: { id: fileId } });
  await getStorage().delete(file.storageKey).catch(() => {});
  refreshAll();
}
