"use server";

import { requireUser } from "@/lib/session";
import { db } from "@/lib/db";
import { normalizeHomeLayout } from "@/lib/home-layout";
import { refreshUi } from "@/lib/refresh-ui";

/** « Personnaliser l'Accueil » (lot L2) : blocs affichés et ordre, pour la personne connectée seulement. */
export async function saveHomeLayout(order: string[], hidden: string[]) {
  const user = await requireUser();
  const layout = normalizeHomeLayout({ order: Array.isArray(order) ? order.slice(0, 50) : [], hidden: Array.isArray(hidden) ? hidden.slice(0, 50) : [] });
  await db.user.update({ where: { id: user.id }, data: { homeLayout: layout } });
  refreshUi();
}

/** Revenir aux blocs et à l'ordre par défaut. */
export async function resetHomeLayout() {
  const user = await requireUser();
  await db.user.update({ where: { id: user.id }, data: { homeLayout: { order: [], hidden: [] } } });
  refreshUi();
}
