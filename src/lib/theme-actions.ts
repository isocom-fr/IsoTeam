"use server";

import { revalidatePath } from "next/cache";

import { db } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { normalizeTheme, type ThemeChoice } from "@/lib/theme";

/** Enregistre l'apparence choisie dans le compte (elle suit la personne sur tous ses appareils). */
export async function saveTheme(choice: ThemeChoice) {
  const user = await requireUser();
  const t = normalizeTheme(choice);
  await db.user.update({ where: { id: user.id }, data: { theme: t === "auto" ? null : t } });
}

/** Densité de l'affichage, enregistrée dans le compte. */
export async function saveDensity(d: "compact" | "confortable") {
  const user = await requireUser();
  await db.user.update({ where: { id: user.id }, data: { density: d === "compact" ? "compact" : "confortable" } });
}

/** « Afficher les noms d'application » sous les icônes de la barre de gauche (lot D5). */
export async function saveShowAppNames(on: boolean) {
  const user = await requireUser();
  await db.user.update({ where: { id: user.id }, data: { showAppNames: on } });
  revalidatePath("/", "layout");
}
