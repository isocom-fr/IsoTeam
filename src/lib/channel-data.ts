import "server-only";
import { db } from "@/lib/db";

/** Membres d'une équipe au format attendu par le composeur (@mentions). */
export async function teamMembers(teamId: string) {
  const ms = await db.membership.findMany({ where: { teamId }, include: { user: true }, orderBy: { user: { name: "asc" } } });
  return ms.map((m) => ({ id: m.userId, name: m.user.name, color: m.user.avatarColor }));
}
