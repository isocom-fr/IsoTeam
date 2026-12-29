"use server";

import bcrypt from "bcryptjs";
import { randomBytes } from "node:crypto";
import { googleEnabled, signIn } from "@/auth";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { db } from "@/lib/db";
import { AVATAR_COLORS, randomColor } from "@/lib/utils";
import { logTeamEvents } from "@/lib/team-events";
import { audit } from "@/lib/audit";
import { fromHHMM } from "@/lib/mail/quiet";
import { notifyTeamAdded } from "@/lib/notify";
import { requireAdmin, requireUser } from "@/lib/session";
import { EMAIL_KINDS, getPolicies } from "@/lib/mail/policy";
import { DEVICE_CHANNELS, getDevicePolicies } from "@/lib/device-policy";
import { getStorage, logStorageError } from "@/lib/storage";
import { getLogo, LOGO_MAX_BYTES, LOGO_TYPES } from "@/lib/branding";
import { normalizeExt } from "@/lib/phone-ext";
import { closeOtherAccess } from "@/lib/account-access";
import { ensureResponsibles } from "@/lib/succession";
import { revokeAllMcp } from "@/lib/mcp/core";
import type { FormState } from "@/lib/actions";
import type { Prisma } from "@prisma/client";
import { UserError } from "@/lib/user-error";
import { withLock } from "@/lib/lock";
import { forgetChannelsFor } from "@/lib/team-cleanup";


const userSchema = z.object({
  name: z.string().trim().min(2, "Indiquez le nom.").max(60),
  email: z.string().trim().toLowerCase().email("Adresse e-mail invalide."),
  title: z.string().trim().max(80).optional(),
  department: z.string().optional(),
  managerId: z.string().optional(),
  role: z.enum(["ADMIN", "USER"]).default("USER"),
});

type Access = { teamId: string; role: "OWNER" | "MEMBER" };

/** Lit les champs access_<teamId> = "" | MEMBER | OWNER. */
function readAccess(formData: FormData): Access[] {
  const out: Access[] = [];
  for (const [k, v] of formData.entries()) {
    if (!k.startsWith("access_")) continue;
    if (v === "MEMBER" || v === "OWNER") out.push({ teamId: k.slice(7), role: v });
  }
  return out;
}

/** Équipes réellement existantes parmi celles du formulaire (audit du 23/12/2026 : identifiant inconnu = erreur brute). */
async function knownAccess(access: Access[]): Promise<Access[]> {
  if (access.length === 0) return access;
  const ok = new Set((await db.team.findMany({ where: { id: { in: access.map((a) => a.teamId) } }, select: { id: true } })).map((t) => t.id));
  return access.filter((a) => ok.has(a.teamId));
}

function done() {
  revalidatePath("/", "layout");
}

/** Dernier administrateur : contrôle et changement sous le même verrou (deux administrateurs qui se rétrogradent l'un l'autre). */
async function keepOneAdmin(leavingId: string, change: (tx: Prisma.TransactionClient) => Promise<unknown>) {
  await withLock("administrateurs", async (tx) => {
    if ((await tx.user.count({ where: { role: "ADMIN", active: true, id: { not: leavingId } } })) === 0) throw new UserError("Il doit rester au moins un administrateur actif.");
    await change(tx);
  });
}

async function activeAdminCount(excludeId?: string) {
  return db.user.count({ where: { role: "ADMIN", active: true, ...(excludeId ? { id: { not: excludeId } } : {}) } });
}

export async function adminCreateUser(_: FormState, formData: FormData): Promise<FormState> {
  const admin = await requireAdmin();
  const parsed = userSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  let password = String(formData.get("password") ?? "");
  if (!password && googleEnabled) password = randomBytes(24).toString("base64url"); // connexion par Google uniquement
  if (password.length < 8) return { error: "Mot de passe provisoire : 8 caractères minimum." };
  if (await db.user.findUnique({ where: { email: parsed.data.email } })) return { error: "Un compte existe déjà avec cette adresse." };
  const access = await knownAccess(readAccess(formData));
  const user = await db.user.create({
    data: {
      name: parsed.data.name,
      email: parsed.data.email,
      role: parsed.data.role,
      title: parsed.data.title || null,
      passwordHash: await bcrypt.hash(password, 10),
      avatarColor: randomColor(AVATAR_COLORS),
      memberships: { create: access.map((a) => ({ teamId: a.teamId, role: a.role })) },
    },
  });
  await audit({ actorId: admin.id, action: "user.create", targetType: "user", targetId: user.id, targetName: user.name, after: { email: user.email, role: user.role, title: user.title, teams: access.length } });
  done();
  redirect(`/admin/utilisateurs/${user.id}?cree=1`);
}

export async function adminUpdateUser(userId: string, _: FormState, formData: FormData): Promise<FormState> {
  const admin = await requireAdmin();
  const parsed = userSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const target = await db.user.findUniqueOrThrow({ where: { id: userId } });
  if (target.deletedAt) return { error: "Ce compte a été supprimé : il ne peut plus être modifié." };
  const clash = await db.user.findFirst({ where: { email: parsed.data.email, id: { not: userId } } });
  if (clash) return { error: "Cette adresse est déjà utilisée par un autre compte." };
  if (target.role === "ADMIN" && parsed.data.role !== "ADMIN") {
    if (userId === admin.id) return { error: "Vous ne pouvez pas retirer vos propres droits d’administrateur." };
    if ((await activeAdminCount(userId)) === 0) return { error: "Il doit rester au moins un administrateur actif." };
  }
  const department = String(formData.get("department") ?? "").trim().slice(0, 60) || null;
  let managerId = String(formData.get("managerId") ?? "") || null;
  if (managerId === userId) return { error: "Une personne ne peut pas être sa propre responsable." };
  // Pas de boucle : le responsable choisi ne doit pas dépendre (directement ou non) de cette personne.
  for (let cur = managerId, i = 0; cur && i < 50; i++) {
    const up = await db.user.findUnique({ where: { id: cur }, select: { managerId: true } });
    if (up?.managerId === userId) return { error: "Ce choix créerait une boucle de responsables." };
    cur = up?.managerId ?? null;
  }
  if (managerId && !(await db.user.findUnique({ where: { id: managerId } }))) managerId = null;
  const ext = normalizeExt(formData.get("phoneExt"));
  if (ext.error) return { error: ext.error };
  const phoneExt = ext.ext;
  const data = { name: parsed.data.name, email: parsed.data.email, role: parsed.data.role, title: parsed.data.title || null, department, managerId, phoneExt };
  if (target.role === "ADMIN" && data.role !== "ADMIN") {
    try {
      await keepOneAdmin(userId, (tx) => tx.user.update({ where: { id: userId }, data }));
    } catch (e) {
      if (e instanceof UserError) return { error: e.message };
      throw e;
    }
  } else await db.user.update({ where: { id: userId }, data });
  const pick = (x: { name: string; email: string; role: string; title: string | null; department: string | null; managerId: string | null; phoneExt: string | null }) => ({ name: x.name, email: x.email, role: x.role, title: x.title, department: x.department, managerId: x.managerId, phoneExt: x.phoneExt });
  const before = pick(target);
  const after = pick({ name: parsed.data.name, email: parsed.data.email, role: parsed.data.role, title: parsed.data.title || null, department, managerId, phoneExt });
  const changed = (Object.keys(after) as (keyof typeof after)[]).filter((k) => before[k] !== after[k]);
  if (changed.length) await audit({ actorId: admin.id, action: "user.update", targetType: "user", targetId: userId, targetName: after.name, before: Object.fromEntries(changed.map((k) => [k, before[k]])), after: Object.fromEntries(changed.map((k) => [k, after[k]])) });
  done();
  return { ok: "Profil enregistré." };
}

export async function adminSetActive(userId: string, active: boolean) {
  const admin = await requireAdmin();
  if (userId === admin.id) throw new UserError("Vous ne pouvez pas désactiver votre propre compte.");
  const target = await db.user.findUniqueOrThrow({ where: { id: userId } });
  if (active && target.deletedAt) throw new UserError("Un compte supprimé ne peut pas être réactivé.");
  if (!active && target.role === "ADMIN" && (await activeAdminCount(userId)) === 0) throw new UserError("Il doit rester au moins un administrateur actif.");
  // Le numéro de session augmente (audit du 28/12/2026) : réactiver le compte plus tard ne ranime pas ses anciennes sessions.
  const change = (tx: Prisma.TransactionClient) => tx.user.update({ where: { id: userId }, data: { active, ...(active ? {} : { sessionVersion: { increment: 1 } }) } });
  if (!active && target.role === "ADMIN") await keepOneAdmin(userId, change);
  else await change(db);
  // Désactivation : appareils et agents IA coupés (lot E, principe 4) ; ses équipes, canaux et projets gardent un responsable.
  if (!active) {
    await closeOtherAccess(userId);
    // Accès aux agents IA retiré pour de bon : réactiver le compte ne le rend pas, un administrateur doit le redonner.
    await db.mcpAccess.updateMany({ where: { userId, revokedAt: null }, data: { revokedAt: new Date(), canPropose: false, canManageTasks: false } });
    await ensureResponsibles();
  }
  if (target.active !== active) await audit({ actorId: admin.id, action: active ? "user.activate" : "user.deactivate", targetType: "user", targetId: userId, targetName: target.name });
  done();
}

/**
 * Supprime un compte (administrateur seulement, confirmation par saisie du nom côté écran et ici).
 * Le compte reste en base pour que ses messages et fichiers restent visibles avec son nom ; il ne peut plus se
 * connecter (désactivé, mot de passe aléatoire, adresse libérée), n'apparaît plus dans les listes, perd ses accès
 * (équipes, canaux privés, groupes de mention, tableaux, cartes) et ses connexions Google et notifications.
 */
export async function adminDeleteUser(userId: string, confirmName: string) {
  const admin = await requireAdmin();
  if (userId === admin.id) throw new UserError("Vous ne pouvez pas supprimer votre propre compte.");
  const target = await db.user.findUniqueOrThrow({ where: { id: userId } });
  if (target.deletedAt) throw new UserError("Ce compte est déjà supprimé.");
  if (confirmName.trim() !== target.name.trim()) throw new UserError("Le nom saisi ne correspond pas : compte non supprimé.");
  if (target.role === "ADMIN" && (await activeAdminCount(userId)) === 0) throw new UserError("Il doit rester au moins un administrateur actif.");
  if (target.role === "ADMIN") await keepOneAdmin(userId, (tx) => tx.user.update({ where: { id: userId }, data: { role: "USER" } }));
  const passwordHash = await bcrypt.hash(randomBytes(32).toString("hex"), 10);
  await db.$transaction([
    db.user.update({
      where: { id: userId },
      data: {
        active: false,
        sessionVersion: { increment: 1 },
        deletedAt: new Date(),
        role: "USER",
        email: `supprime-${userId}@comptes-supprimes.invalid`,
        passwordHash,
        managerId: null,
        statusMessage: null,
        statusExpiresAt: null,
        presence: null,
        workLocation: null,
        workLocationDay: null,
      },
    }),
    db.user.updateMany({ where: { managerId: userId }, data: { managerId: null } }),
    db.membership.deleteMany({ where: { userId } }),
    db.channelMember.deleteMany({ where: { userId } }),
    db.channelFollow.deleteMany({ where: { userId } }),
    db.mentionGroupMember.deleteMany({ where: { userId } }),
    db.taskProjectManager.deleteMany({ where: { userId } }),
    db.taskBoardMember.deleteMany({ where: { userId } }),
    db.taskCardMember.deleteMany({ where: { userId } }),
    db.googleToken.deleteMany({ where: { userId } }),
    db.pushSubscription.deleteMany({ where: { userId } }),
    db.mcpAccess.updateMany({ where: { userId, revokedAt: null }, data: { revokedAt: new Date(), canPropose: false, canManageTasks: false } }),
  ]);
  await revokeAllMcp(userId);
  await ensureResponsibles();
  await audit({ actorId: admin.id, action: "user.delete", targetType: "user", targetId: userId, targetName: target.name, before: { email: target.email, role: target.role } });
  done();
  redirect("/admin");
}

export async function adminResetPassword(userId: string, _: FormState, formData: FormData): Promise<FormState> {
  const admin = await requireAdmin();
  const password = String(formData.get("password") ?? "");
  if (password.length < 8) return { error: "8 caractères minimum." };
  const current = await db.user.findUnique({ where: { id: userId }, select: { deletedAt: true } });
  if (!current || current.deletedAt) return { error: "Ce compte a été supprimé." };
  // Nouveau mot de passe : les sessions ouvertes de la personne sont fermées (audit du 23/12/2026).
  const target = await db.user.update({ where: { id: userId }, data: { passwordHash: await bcrypt.hash(password, 10), sessionVersion: { increment: 1 } } });
  await closeOtherAccess(userId);
  await audit({ actorId: admin.id, action: "user.password", targetType: "user", targetId: userId, targetName: target.name }); // jamais le mot de passe
  return { ok: "Mot de passe modifié. Communiquez-le à la personne par un canal sûr." };
}

/** Remplace les accès d'un utilisateur à toutes les équipes en une fois. */
export async function adminSetUserAccess(userId: string, _: FormState, formData: FormData): Promise<FormState> {
  const admin = await requireAdmin();
  if (!(await db.user.count({ where: { id: userId, deletedAt: null } }))) return { error: "Ce compte a été supprimé : il ne peut plus être modifié." };
  const wanted = new Map(readAccess(formData).map((a) => [a.teamId, a.role]));
  const teams = await db.team.findMany({ include: { memberships: true } });
  const problems: string[] = [];
  const ops = [];
  const added: string[] = [];
  const events: Parameters<typeof logTeamEvents>[0] = [];
  for (const t of teams) {
    const current = t.memberships.find((m) => m.userId === userId);
    const next = wanted.get(t.id) ?? null;
    if ((current?.role ?? null) === next) continue;
    const otherOwners = t.memberships.filter((m) => m.role === "OWNER" && m.userId !== userId).length;
    if (current?.role === "OWNER" && next !== "OWNER" && otherOwners === 0) {
      problems.push(t.name);
      continue;
    }
    if (!next) {
      ops.push(db.membership.delete({ where: { id: current!.id } }));
      ops.push(db.channelMember.deleteMany({ where: { userId, channel: { teamId: t.id } } })); // canaux privés (lot C6)
      events.push({ teamId: t.id, actorId: admin.id, targetId: userId, kind: "removed" });
    } else if (current) {
      ops.push(db.membership.update({ where: { id: current.id }, data: { role: next } }));
      events.push({ teamId: t.id, actorId: admin.id, targetId: userId, kind: next === "OWNER" ? "owner" : "member" });
    } else {
      ops.push(db.membership.create({ data: { userId, teamId: t.id, role: next } }));
      added.push(t.id);
      events.push({ teamId: t.id, actorId: admin.id, targetId: userId, kind: "added" });
      if (next === "OWNER") events.push({ teamId: t.id, actorId: admin.id, targetId: userId, kind: "owner" });
    }
  }
  await db.$transaction(ops);
  for (const e of events) if (e.kind === "removed") await forgetChannelsFor(userId, { teamId: e.teamId });
  if (events.some((e) => e.kind === "removed")) await ensureResponsibles();
  await logTeamEvents(events);
  if (events.length) {
    const who = await db.user.findUnique({ where: { id: userId }, select: { name: true } });
    const teamName = new Map(teams.map((t) => [t.id, t.name]));
    await audit({ actorId: admin.id, action: "user.access", targetType: "user", targetId: userId, targetName: who?.name, after: events.map((e) => `${teamName.get(e.teamId)} : ${e.kind}`) });
  }
  for (const teamId of added) notifyTeamAdded([userId], teamId, admin.id);
  done();
  if (problems.length) return { error: `Accès enregistrés, sauf pour ${problems.join(", ")} : une équipe doit garder au moins un propriétaire.` };
  return { ok: "Accès aux équipes enregistrés." };
}

/** Ajoute plusieurs personnes à une équipe depuis la fiche équipe. */
export async function adminAddTeamMembers(teamId: string, _: FormState, formData: FormData): Promise<FormState> {
  const admin = await requireAdmin();
  const role = formData.get("role") === "OWNER" ? "OWNER" : "MEMBER";
  // Comptes actifs seulement, équipe existante (audit du 23/12/2026).
  if (!(await db.team.count({ where: { id: teamId } }))) return { error: "Cette équipe n’existe plus." };
  const asked = [...new Set(formData.getAll("userIds").map(String).filter(Boolean))];
  const ids = (await db.user.findMany({ where: { id: { in: asked }, active: true, deletedAt: null }, select: { id: true } })).map((u) => u.id);
  if (ids.length === 0) return { error: asked.length ? "Ces comptes sont désactivés ou supprimés." : "Choisissez au moins une personne." };
  const already = new Set((await db.membership.findMany({ where: { teamId, userId: { in: ids } }, select: { userId: true } })).map((m) => m.userId));
  await db.membership.createMany({ data: ids.map((userId) => ({ userId, teamId, role })), skipDuplicates: true });
  const fresh = ids.filter((id) => !already.has(id));
  await logTeamEvents(fresh.flatMap((id) => [{ teamId, actorId: admin.id, targetId: id, kind: "added" as const }, ...(role === "OWNER" ? [{ teamId, actorId: admin.id, targetId: id, kind: "owner" as const }] : [])]));
  notifyTeamAdded(fresh, teamId, admin.id);
  if (fresh.length) {
    const [team, people] = await Promise.all([db.team.findUnique({ where: { id: teamId }, select: { name: true } }), db.user.findMany({ where: { id: { in: fresh } }, select: { name: true } })]);
    await audit({ actorId: admin.id, action: "team.members", targetType: "team", targetId: teamId, targetName: team?.name, after: { role, people: people.map((p) => p.name) } });
  }
  done();
  const skipped = ids.length - fresh.length;
  return { ok: `${fresh.length} personne${fresh.length > 1 ? "s" : ""} ajoutée${fresh.length > 1 ? "s" : ""}${skipped ? ` (${skipped} déjà membre${skipped > 1 ? "s" : ""})` : ""}.` };
}

export async function adminSetTeamRole(membershipId: string, role: "OWNER" | "MEMBER" | "NONE") {
  const admin = await requireAdmin();
  const m = await db.membership.findUniqueOrThrow({ where: { id: membershipId } });
  if (m.role === "OWNER" && role !== "OWNER") {
    const others = await db.membership.count({ where: { teamId: m.teamId, role: "OWNER", id: { not: m.id }, user: { active: true } } });
    if (others === 0) throw new UserError("Une équipe doit garder au moins un propriétaire.");
  }
  if (role === "NONE") {
    await db.membership.delete({ where: { id: membershipId } });
    await db.channelMember.deleteMany({ where: { userId: m.userId, channel: { teamId: m.teamId } } }); // canaux privés (lot C6)
    await forgetChannelsFor(m.userId, { teamId: m.teamId });
    await ensureResponsibles();
  }
  else await db.membership.update({ where: { id: membershipId }, data: { role } });
  if (role !== m.role) {
    await logTeamEvents([{ teamId: m.teamId, actorId: admin.id, targetId: m.userId, kind: role === "NONE" ? "removed" : role === "OWNER" ? "owner" : "member" }]);
    const [team, who] = await Promise.all([db.team.findUnique({ where: { id: m.teamId }, select: { name: true } }), db.user.findUnique({ where: { id: m.userId }, select: { name: true } })]);
    await audit({ actorId: admin.id, action: "team.role", targetType: "team", targetId: m.teamId, targetName: team?.name, before: { person: who?.name, role: m.role }, after: { person: who?.name, role } });
  }
  done();
}

export async function adminSetTeamVisibility(teamId: string, visibility: "PUBLIC" | "PRIVATE") {
  const admin = await requireAdmin();
  if (visibility !== "PUBLIC" && visibility !== "PRIVATE") throw new UserError("Visibilité inconnue.");
  const before = await db.team.findUniqueOrThrow({ where: { id: teamId }, select: { name: true, visibility: true } });
  await db.team.update({ where: { id: teamId }, data: { visibility } });
  if (before.visibility !== visibility) await audit({ actorId: admin.id, action: "team.visibility", targetType: "team", targetId: teamId, targetName: before.name, before: before.visibility, after: visibility });
  done();
}

/* ---------- Mon compte ---------- */

export async function changeOwnPassword(_: FormState, formData: FormData): Promise<FormState> {
  const user = await requireUser();
  const current = String(formData.get("current") ?? "");
  const next = String(formData.get("next") ?? "");
  if (!(await bcrypt.compare(current, user.passwordHash))) return { error: "Mot de passe actuel incorrect." };
  if (next.length < 8) return { error: "Nouveau mot de passe : 8 caractères minimum." };
  if (next !== String(formData.get("confirm") ?? "")) return { error: "Les deux mots de passe ne correspondent pas." };
  // Les autres appareils sont déconnectés (audit du 23/12/2026) ; celui-ci reçoit aussitôt une nouvelle session.
  await db.user.update({ where: { id: user.id }, data: { passwordHash: await bcrypt.hash(next, 10), sessionVersion: { increment: 1 } } });
  await closeOtherAccess(user.id);
  await signIn("credentials", { email: user.email, password: next, redirect: false });
  // Sans redirection, Next relit la page avec l'ancienne session et renvoie à la connexion sans rien dire (audit du 28/12/2026).
  redirect("/compte?mdp=ok");
}

const NOTIF_FIELDS = ["emailSkipWhenActive", "quietWeekend", "quietEnabled"] as const;

/** Préférences de notification par e-mail de l'utilisateur connecté. */
export async function saveNotificationPrefs(_: FormState, formData: FormData): Promise<FormState> {
  const user = await requireUser();
  const data: Record<string, boolean | number> = Object.fromEntries(NOTIF_FIELDS.map((f) => [f, formData.get(f) === "on"]));
  // Types d'e-mails : seuls ceux que l'administrateur n'a pas verrouillés sont enregistrés.
  const policies = await getPolicies();
  for (const k of EMAIL_KINDS) if (!policies[k.kind].locked) data[k.field] = formData.get(k.field) === "on";
  if (data.quietEnabled) {
    const start = fromHHMM(String(formData.get("quietStart") ?? ""));
    const end = fromHHMM(String(formData.get("quietEnd") ?? ""));
    if (start === null || end === null) return { error: "Indiquez des heures valides pour la période de tranquillité." };
    data.quietStart = start;
    data.quietEnd = end;
  }
  await db.user.update({ where: { id: user.id }, data });
  return { ok: "Préférences enregistrées." };
}

/* ---------- Notifications par e-mail : défauts de l'administrateur ---------- */

export async function adminSaveEmailPolicies(_: FormState, formData: FormData): Promise<FormState> {
  const admin = await requireAdmin();
  const resets: string[] = [];
  const beforePolicies = await db.emailPolicy.findMany({ select: { kind: true, defaultOn: true, locked: true }, orderBy: { kind: "asc" } });
  await db.$transaction(async (tx) => {
    for (const k of EMAIL_KINDS) {
      const defaultOn = formData.get(`default_${k.kind}`) === "on";
      const locked = formData.get(`locked_${k.kind}`) === "on";
      await tx.emailPolicy.upsert({ where: { kind: k.kind }, create: { kind: k.kind, defaultOn, locked }, update: { defaultOn, locked } });
      if (formData.get(`reset_${k.kind}`) === "on") {
        await tx.user.updateMany({ data: { [k.field]: null } });
        resets.push(k.label);
      }
    }
  });
  const afterPolicies = await db.emailPolicy.findMany({ select: { kind: true, defaultOn: true, locked: true }, orderBy: { kind: "asc" } });
  if (JSON.stringify(beforePolicies) !== JSON.stringify(afterPolicies) || resets.length)
    await audit({ actorId: admin.id, action: "policy.email", targetType: "policy", targetName: "E-mails", before: beforePolicies, after: { policies: afterPolicies, resets } });
  revalidatePath("/admin/notifications");
  revalidatePath("/compte");
  return { ok: resets.length ? `Réglages enregistrés. Choix personnels effacés pour : ${resets.join(", ")}.` : "Réglages enregistrés." };
}

/* ---------- Notifications sur l'appareil ---------- */

/** Choix personnels de l'utilisateur connecté pour les canaux que l'administrateur laisse libres. */
export async function saveDevicePrefs(_: FormState, formData: FormData): Promise<FormState> {
  const user = await requireUser();
  const policies = await getDevicePolicies();
  const data: Record<string, boolean> = {};
  for (const c of DEVICE_CHANNELS) {
    const p = policies[c.channel];
    if (p.enabled && !p.locked) data[c.field] = formData.get(c.field) === "on";
  }
  if (Object.keys(data).length) await db.user.update({ where: { id: user.id }, data });
  revalidatePath("/", "layout");
  return { ok: "Préférences enregistrées." };
}

export async function adminSaveDevicePolicies(_: FormState, formData: FormData): Promise<FormState> {
  const admin = await requireAdmin();
  const resets: string[] = [];
  const beforePolicies = await db.devicePolicy.findMany({ select: { channel: true, enabled: true, defaultOn: true, locked: true }, orderBy: { channel: "asc" } });
  await db.$transaction(async (tx) => {
    for (const c of DEVICE_CHANNELS) {
      const enabled = formData.get(`enabled_${c.channel}`) === "on";
      const defaultOn = formData.get(`default_${c.channel}`) === "on";
      const locked = formData.get(`locked_${c.channel}`) === "on";
      await tx.devicePolicy.upsert({ where: { channel: c.channel }, create: { channel: c.channel, enabled, defaultOn, locked }, update: { enabled, defaultOn, locked } });
      if (formData.get(`reset_${c.channel}`) === "on") {
        await tx.user.updateMany({ data: { [c.field]: null } });
        resets.push(c.label);
      }
    }
  });
  const afterPolicies = await db.devicePolicy.findMany({ select: { channel: true, enabled: true, defaultOn: true, locked: true }, orderBy: { channel: "asc" } });
  if (JSON.stringify(beforePolicies) !== JSON.stringify(afterPolicies) || resets.length)
    await audit({ actorId: admin.id, action: "policy.device", targetType: "policy", targetName: "Notifications des appareils", before: beforePolicies, after: { policies: afterPolicies, resets } });
  revalidatePath("/", "layout");
  return { ok: resets.length ? `Réglages enregistrés. Choix personnels effacés pour : ${resets.join(", ")}.` : "Réglages enregistrés." };
}

/** Notification de test vers tous les appareils abonnés de la personne connectée (ignore tranquillité et présence). */
export async function sendTestPush(): Promise<FormState> {
  const user = await requireUser();
  const { pushConfigured, sendPush } = await import("@/lib/push");
  if (!pushConfigured()) return { error: "Les notifications système ne sont pas configurées sur le serveur (clés VAPID)." };
  const policies = await getDevicePolicies();
  const { wantsDevice } = await import("@/lib/device-policy");
  if (!wantsDevice(user, "push", policies)) return { error: "Les notifications système sont désactivées pour votre compte." };
  const sent = await sendPush([{ userId: user.id, title: "Test IsoTeams", body: "Les notifications fonctionnent sur cet appareil.", url: "/compte#notifications", tag: "test" }], { force: true });
  return sent ? { ok: `Notification envoyée à ${sent} appareil${sent > 1 ? "s" : ""}.` } : { error: "Aucune notification envoyée : le navigateur a refusé ou n’est plus abonné. Désactivez puis réactivez les notifications sur cet appareil." };
}

/* ---------- Raccourcis de la barre latérale ---------- */

const httpUrl = z
  .string()
  .trim()
  .url("Adresse invalide (ex. https://exemple.fr).")
  .refine((u) => /^https?:\/\//i.test(u), "L’adresse doit commencer par https:// ou http://.");

const linkSchema = z.object({
  label: z.string().trim().min(1, "Donnez un nom au raccourci.").max(20, "20 caractères maximum pour tenir dans la barre."),
  url: httpUrl,
  icon: z.string().trim().max(30).default("link"),
  iconUrl: z.union([z.literal(""), httpUrl]).optional(),
});

export async function adminSaveLink(linkId: string | null, _: FormState, formData: FormData): Promise<FormState> {
  const admin = await requireAdmin();
  const parsed = linkSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const data = { ...parsed.data, iconUrl: parsed.data.iconUrl || null, enabled: formData.get("enabled") === "on" };
  if (linkId) {
    await db.appLink.update({ where: { id: linkId }, data });
  } else {
    const last = await db.appLink.aggregate({ _max: { position: true } });
    await db.appLink.create({ data: { ...data, enabled: true, position: (last._max.position ?? 0) + 1 } });
  }
  await audit({ actorId: admin.id, action: "link.save", targetType: "link", targetId: linkId, targetName: data.label, after: { url: data.url, enabled: data.enabled } });
  done();
  return { ok: linkId ? "Raccourci enregistré." : "Raccourci ajouté." };
}

export async function adminDeleteLink(linkId: string) {
  const admin = await requireAdmin();
  const link = await db.appLink.delete({ where: { id: linkId } });
  await audit({ actorId: admin.id, action: "link.delete", targetType: "link", targetId: linkId, targetName: link.label, before: { url: link.url } });
  done();
}

export async function adminMoveLink(linkId: string, dir: "up" | "down") {
  const admin = await requireAdmin();
  const links = await db.appLink.findMany({ orderBy: [{ position: "asc" }, { createdAt: "asc" }] });
  const i = links.findIndex((l) => l.id === linkId);
  const j = dir === "up" ? i - 1 : i + 1;
  if (i < 0 || j < 0 || j >= links.length) return;
  [links[i], links[j]] = [links[j], links[i]];
  await db.$transaction(links.map((l, k) => db.appLink.update({ where: { id: l.id }, data: { position: k + 1 } })));
  await audit({ actorId: admin.id, action: "link.move", targetType: "link", targetId: linkId, targetName: links[j].label, after: dir === "up" ? "vers le haut" : "vers le bas" });
  done();
}

/* ---------- Groupes de mention (@prod, @commerciaux…) ---------- */

/** Identifiants réservés : mentions collectives existantes. */
const RESERVED_HANDLES = ["canal", "equipe", "équipe", "channel", "team", "tous"];

const groupSchema = z.object({
  handle: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9][a-z0-9-]{1,29}$/, "Identifiant : 2 à 30 caractères, lettres minuscules sans accent, chiffres et tirets.")
    .refine((h) => !RESERVED_HANDLES.includes(h), "Cet identifiant est réservé."),
  name: z.string().trim().min(2, "Donnez un nom au groupe.").max(60),
});

export async function adminSaveGroup(groupId: string | null, _: FormState, formData: FormData): Promise<FormState> {
  const admin = await requireAdmin();
  const parsed = groupSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const userIds = [...new Set(formData.getAll("userIds").map(String).filter(Boolean))];
  const clash = await db.mentionGroup.findUnique({ where: { handle: parsed.data.handle } });
  if (clash && clash.id !== groupId) return { error: `@${parsed.data.handle} existe déjà.` };
  if (userIds.length && (await db.user.count({ where: { id: { in: userIds } } })) !== userIds.length) return { error: "Une des personnes choisies n’existe plus." };
  if (groupId) {
    await db.$transaction([
      db.mentionGroup.update({ where: { id: groupId }, data: parsed.data }),
      db.mentionGroupMember.deleteMany({ where: { groupId } }),
      db.mentionGroupMember.createMany({ data: userIds.map((userId) => ({ groupId, userId })) }),
    ]);
  } else {
    await db.mentionGroup.create({ data: { ...parsed.data, members: { create: userIds.map((userId) => ({ userId })) } } });
  }
  await audit({ actorId: admin.id, action: "group.save", targetType: "group", targetId: groupId, targetName: `@${parsed.data.handle}`, after: { name: parsed.data.name, members: userIds.length } });
  done();
  return { ok: groupId ? "Groupe enregistré." : `Groupe @${parsed.data.handle} créé.` };
}

export async function adminDeleteGroup(groupId: string) {
  const admin = await requireAdmin();
  const g = await db.mentionGroup.delete({ where: { id: groupId } });
  await audit({ actorId: admin.id, action: "group.delete", targetType: "group", targetId: groupId, targetName: `@${g.handle}` });
  done();
}

/** Administration > Fichiers : suppression définitive (base + stockage) d'une sélection de fichiers. */
export async function adminDeleteFiles(ids: string[]): Promise<{ deleted: number; freed: number }> {
  const admin = await requireAdmin();
  const unique = [...new Set(ids.filter((x) => typeof x === "string"))].slice(0, 500);
  if (unique.length === 0) return { deleted: 0, freed: 0 };
  const files = await db.file.findMany({ where: { id: { in: unique } }, select: { id: true, size: true, storageKey: true, name: true } });
  if (files.length) await audit({ actorId: admin.id, action: "files.delete", targetType: "file", targetName: `${files.length} fichier(s)`, before: files.slice(0, 50).map((f) => f.name) });
  await db.file.deleteMany({ where: { id: { in: files.map((f) => f.id) } } });
  // La base d'abord : si la suppression physique échoue, le fichier n'est plus référencé (journalisé pour nettoyage).
  await Promise.all(files.map((f) => getStorage().delete(f.storageKey).catch((e) => console.error("Suppression stockage", f.storageKey, e))));
  revalidatePath("/", "layout");
  return { deleted: files.length, freed: files.reduce((n, f) => n + f.size, 0) };
}

/** Administration : envoie tout de suite un e-mail de test à l'administrateur (vérifie la configuration d'envoi). */
export async function adminSendTestMail(): Promise<FormState> {
  const user = await requireAdmin();
  const { deliver, mailDriver } = await import("@/lib/mail/transport");
  const { renderMail } = await import("@/lib/mail/template");
  if (mailDriver() === "off") return { error: "L’envoi d’e-mails est désactivé sur ce serveur." };
  try {
    await deliver({
      to: user.email,
      subject: "IsoTeams : e-mail de test",
      ...renderMail({ title: "L’envoi d’e-mails fonctionne", intro: "Cet e-mail de test a été demandé depuis l’administration d’IsoTeams.", cta: "Ouvrir IsoTeams", href: "/activite" }),
    });
    return { ok: `E-mail de test envoyé à ${user.email}.` };
  } catch (e) {
    console.error("[mail:test]", e);
    return { error: e instanceof Error ? e.message : "Envoi impossible." };
  }
}

/** Logo de la barre du haut : PNG, JPEG, WebP ou SVG, 512 Ko au plus (administrateur). */
export async function adminSetLogo(_: FormState, formData: FormData): Promise<FormState> {
  const admin = await requireAdmin();
  const file = formData.get("logo");
  if (!(file instanceof File) || file.size === 0) return { error: "Choisissez une image." };
  const ext = LOGO_TYPES[file.type];
  if (!ext) return { error: "Format accepté : PNG, JPEG, WebP ou SVG." };
  if (file.size > LOGO_MAX_BYTES) return { error: "Image trop lourde (512 Ko au plus)." };
  const data = Buffer.from(await file.arrayBuffer());
  if (file.type === "image/svg+xml" && !/<svg[\s>]/i.test(data.toString("utf8", 0, Math.min(data.length, 4096)))) return { error: "Ce fichier SVG n’est pas valide." };
  const previous = await getLogo();
  const v = Date.now();
  const key = `branding/logo-${v}${ext}`;
  await getStorage().put(key, data, file.type);
  await db.appSetting.upsert({ where: { key: "logo" }, update: { value: JSON.stringify({ key, type: file.type, v }) }, create: { key: "logo", value: JSON.stringify({ key, type: file.type, v }) } });
  if (previous) await getStorage().delete(previous.key).catch(logStorageError);
  await audit({ actorId: admin.id, action: "app.logo", targetType: "app", targetId: "logo", targetName: "Logo", after: { type: file.type, taille: file.size } });
  done();
  return { ok: "Logo enregistré." };
}

/** Retour au logo IsoTeams d'origine. */
export async function adminResetLogo() {
  const admin = await requireAdmin();
  const previous = await getLogo();
  await db.appSetting.deleteMany({ where: { key: "logo" } });
  if (previous) await getStorage().delete(previous.key).catch(logStorageError);
  await audit({ actorId: admin.id, action: "app.logo", targetType: "app", targetId: "logo", targetName: "Logo", after: { origine: true } });
  done();
}
