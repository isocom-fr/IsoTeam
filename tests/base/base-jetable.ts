import { db } from "../../src/lib/db";

/** Ces essais modifient la base : seulement si on le demande, et seulement sur les données d'exemple. */
export const skip = process.env.ISOTEAMS_BASE_JETABLE === "oui" ? false : "base jetable non indiquée (ISOTEAMS_BASE_JETABLE=oui)";

/** Comptes des données d'exemple ; refuse de continuer s'il existe un seul autre compte (vraie base). */
export async function demoUsers() {
  const users = await db.user.findMany({ select: { id: true, name: true, email: true, active: true }, orderBy: { email: "asc" } });
  if (users.length === 0) throw new Error("Base vide : lancer d'abord ISOTEAMS_DONNEES_EXEMPLE=oui npm run db:exemple");
  if (users.some((u) => !u.email.endsWith("@isoteams.dev"))) throw new Error("Refusé : cette base contient de vrais comptes.");
  return users.filter((u) => u.active);
}
