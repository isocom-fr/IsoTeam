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
import { slugify, TEAM_COLORS } from "@/lib/utils";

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
    if (err instanceof AuthError) return { error: "That email and password don't match an account." };
    throw err;
  }
}

const signupSchema = z.object({
  name: z.string().trim().min(2, "Tell us your name.").max(60),
  email: z.string().trim().toLowerCase().email("That email doesn't look right."),
  password: z.string().min(8, "Use at least 8 characters."),
});

export async function signup(_: FormState, formData: FormData): Promise<FormState> {
  const parsed = signupSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const { name, email, password } = parsed.data;
  if (await db.user.findUnique({ where: { email } })) return { error: "An account with that email already exists." };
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
  name: z.string().trim().min(2, "Give the team a name.").max(50),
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
      channels: { create: { name: "General", slug: "general", isDefault: true, description: "Team-wide news and questions." } },
    },
  });
  refreshAll();
  redirect(`/t/${slug}/general`);
}

async function requireOwner(teamId: string) {
  const user = await requireUser();
  const m = await requireMember(teamId, user.id);
  if (m.role !== "OWNER") throw new Error("Only team owners can do that.");
  return user;
}

export async function updateTeam(teamId: string, _: FormState, formData: FormData): Promise<FormState> {
  await requireOwner(teamId);
  const parsed = teamSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  await db.team.update({ where: { id: teamId }, data: parsed.data });
  refreshAll();
  return { ok: "Saved." };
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
  if (team.visibility !== "PUBLIC") throw new Error("This team is private.");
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
    if (owners <= 1) throw new Error("Hand ownership to someone else before leaving.");
  }
  await db.membership.delete({ where: { id: m.id } });
  refreshAll();
  redirect("/teams");
}

export async function addMember(teamId: string, _: FormState, formData: FormData): Promise<FormState> {
  await requireOwner(teamId);
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const target = await db.user.findUnique({ where: { email } });
  if (!target) return { error: "No one with that email has a IsoTeams account yet." };
  const exists = await db.membership.findUnique({ where: { userId_teamId: { userId: target.id, teamId } } });
  if (exists) return { error: `${target.name} is already in this team.` };
  await db.membership.create({ data: { userId: target.id, teamId } });
  refreshAll();
  return { ok: `${target.name} added.` };
}

export async function setMemberRole(membershipId: string, role: "OWNER" | "MEMBER") {
  const m = await db.membership.findUniqueOrThrow({ where: { id: membershipId } });
  await requireOwner(m.teamId);
  if (role === "MEMBER" && m.role === "OWNER") {
    const owners = await db.membership.count({ where: { teamId: m.teamId, role: "OWNER" } });
    if (owners <= 1) throw new Error("A team needs at least one owner.");
  }
  await db.membership.update({ where: { id: membershipId }, data: { role } });
  refreshAll();
}

export async function removeMember(membershipId: string) {
  const m = await db.membership.findUniqueOrThrow({ where: { id: membershipId } });
  const user = await requireOwner(m.teamId);
  if (m.userId === user.id) throw new Error("Use 'Leave team' to remove yourself.");
  await db.membership.delete({ where: { id: membershipId } });
  refreshAll();
}

/* ---------- Channels ---------- */

const channelSchema = z.object({
  name: z.string().trim().min(2, "Give the channel a name.").max(40),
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
  return { ok: "Saved." };
}

export async function deleteChannel(channelId: string) {
  const channel = await db.channel.findUniqueOrThrow({ where: { id: channelId }, include: { team: true } });
  if (channel.isDefault) throw new Error("The General channel can't be deleted.");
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
  if (!body) return { error: "Write something first." };
  if (body.length > 4000) return { error: "Keep it under 4,000 characters." };
  if (parentId) {
    const parent = await db.message.findUnique({ where: { id: parentId } });
    if (!parent || parent.channelId !== channelId || parent.parentId) return { error: "That conversation no longer exists." };
  }
  await db.message.create({ data: { channelId, authorId: user.id, body, parentId } });
  refreshAll();
  return { ok: "sent" };
}

export async function editMessage(messageId: string, body: string) {
  const user = await requireUser();
  const msg = await db.message.findUniqueOrThrow({ where: { id: messageId } });
  if (msg.authorId !== user.id) throw new Error("You can only edit your own messages.");
  const text = body.trim();
  if (!text) throw new Error("Message can't be empty.");
  await db.message.update({ where: { id: messageId }, data: { body: text.slice(0, 4000), editedAt: new Date() } });
  refreshAll();
}

export async function deleteMessage(messageId: string) {
  const user = await requireUser();
  const msg = await db.message.findUniqueOrThrow({ where: { id: messageId }, include: { channel: true } });
  const m = await requireMember(msg.channel.teamId, user.id);
  if (msg.authorId !== user.id && m.role !== "OWNER") throw new Error("You can't delete this message.");
  await db.message.delete({ where: { id: messageId } });
  refreshAll();
}

/* ---------- Files ---------- */

export async function deleteFile(fileId: string) {
  const user = await requireUser();
  const file = await db.file.findUniqueOrThrow({ where: { id: fileId } });
  const m = await requireMember(file.teamId, user.id);
  if (file.uploaderId !== user.id && m.role !== "OWNER") throw new Error("Only the uploader or a team owner can delete this file.");
  await db.file.delete({ where: { id: fileId } });
  await getStorage().delete(file.storageKey).catch(() => {});
  refreshAll();
}
