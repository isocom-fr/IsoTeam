import "server-only";
import { db } from "@/lib/db";
import type { MentionItem } from "@/components/client/rich-editor";

/** Membres d'une équipe au format attendu par le composeur (@mentions). */
export async function teamMembers(teamId: string) {
  const ms = await db.membership.findMany({ where: { teamId }, include: { user: true }, orderBy: { user: { name: "asc" } } });
  return ms.map((m) => ({ id: m.userId, name: m.user.name, color: m.user.avatarColor }));
}

/** Suggestions @ dans un canal : @canal, @équipe, groupes définis par l'administrateur, puis les membres. */
export function mentionItems(members: { id: string; name: string; color: string }[], groups: { id: string; handle: string; name: string }[]): MentionItem[] {
  return [
    { id: "@canal", label: "canal", hint: "Tous les membres" },
    { id: "@equipe", label: "équipe", hint: "Toute l’équipe" },
    ...groups.map((g) => ({ id: `group:${g.id}`, label: g.handle, hint: g.name })),
    ...members.map((m) => ({ id: m.id, label: m.name, color: m.color })),
  ];
}

export async function channelMentionItems(teamId: string) {
  const [members, groups] = await Promise.all([
    teamMembers(teamId),
    db.mentionGroup.findMany({ orderBy: { handle: "asc" }, select: { id: true, handle: true, name: true } }),
  ]);
  return { members, groups, items: mentionItems(members, groups) };
}
