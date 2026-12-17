// Session simulée pour la recette : la personne « connectée » est fixée par le scénario.
import { db } from "@/lib/db";
export const current: { id: string | null } = { id: null };
export async function requireUser() {
  if (!current.id) throw new Error("NEXT_REDIRECT /login");
  const user = await db.user.findUnique({ where: { id: current.id } });
  if (!user || !user.active) throw new Error("NEXT_REDIRECT /login");
  return user;
}
export async function apiUser() {
  return current.id ? db.user.findUnique({ where: { id: current.id } }) : null;
}
export async function requireAdmin() {
  const u = await requireUser();
  if (u.role !== "ADMIN") throw new Error("NEXT_NOT_FOUND");
  return u;
}
export async function requireMember(teamId: string, userId: string) {
  const m = await db.membership.findUnique({ where: { userId_teamId: { userId, teamId } } });
  if (!m) throw new Error("Vous n’êtes pas membre de cette équipe.");
  return m;
}
export const signupOpen = () => false;
