import "server-only";
import { db } from "@/lib/db";
import { isPrivate } from "@/lib/channel-access-rules";
import type { MentionItem } from "@/components/client/rich-editor";

/** Personnes à mentionner : comptes actifs de l'équipe, et dans un canal privé seulement ses membres. */
export async function teamMembers(teamId: string, channel?: { id: string; visibility?: string | null }) {
  const inChannel = channel && isPrivate(channel) ? { channelMemberships: { some: { channelId: channel.id } } } : {};
  const ms = await db.membership.findMany({ where: { teamId, user: { active: true, ...inChannel } }, include: { user: true }, orderBy: { user: { name: "asc" } } });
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

export async function channelMentionItems(teamId: string, channel: { id: string; visibility?: string | null }) {
  const [members, groups] = await Promise.all([
    teamMembers(teamId, channel),
    db.mentionGroup.findMany({ orderBy: { handle: "asc" }, select: { id: true, handle: true, name: true } }),
  ]);
  return { members, groups, items: mentionItems(members, groups) };
}
