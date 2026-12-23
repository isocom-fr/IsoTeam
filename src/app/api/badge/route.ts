import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { db } from "@/lib/db";
import { badgeCount } from "@/lib/badge";
import { getDevicePolicies, wantsDevice } from "@/lib/device-policy";
import { fingerprint } from "@/lib/changes";

/**
 * Total gardé en mémoire tant que rien n'a changé pour la personne (audit du 23/12/2026) : l'empreinte des changements
 * (quelques agrégats) remplace le recalcul complet d'Activité à chaque relecture de la pastille, toutes les 30 s par onglet.
 */
const g = globalThis as unknown as { __badgeCache?: Map<string, { key: string; total: number; at: number }> };
const badgeCache = (g.__badgeCache ??= new Map());
const BADGE_TTL_MS = 5 * 60_000;

/**
 * Compteur de non-lus pour la pastille de l'onglet : GET /api/badge
 * → { total, tab, icon, paused, sound, flash, last } ; tab / icon = false si l'administrateur a coupé le canal ou si la personne l'a désactivé.
 */
export async function GET() {
  const session = await auth();
  const id = session?.user?.id;
  const user = id ? await db.user.findUnique({ where: { id } }) : null;
  if (!user || !user.active) return NextResponse.json({ error: "Non connecté." }, { status: 401 });
  const policies = await getDevicePolicies();
  const tab = wantsDevice(user, "tab", policies);
  const icon = wantsDevice(user, "icon", policies);
  let total = 0;
  if (tab || icon) {
    const key = `${await fingerprint(user.id, null)}#${user.activityReadAt.getTime()}`;
    const hit = badgeCache.get(user.id);
    if (hit && hit.key === key && Date.now() - hit.at < BADGE_TTL_MS) total = hit.total;
    else {
      total = (await badgeCount(user)).total;
      if (badgeCache.size > 2000) badgeCache.clear();
      badgeCache.set(user.id, { key, total, at: Date.now() });
    }
  }
  // Son et onglet qui clignote (lot C4) : auteur du dernier message privé non lu, pause des notifications.
  const paused = !!(user.notifPausedUntil && user.notifPausedUntil > new Date());
  const last = await db.chatMessage.findFirst({
    where: { kind: "message", deletedAt: null, authorId: { not: user.id }, conversation: { members: { some: { userId: user.id, mutedAt: null } } } },
    orderBy: { createdAt: "desc" },
    select: { id: true, author: { select: { name: true } } },
  });
  return NextResponse.json(
    { total, tab, icon, paused, sound: user.notifSound, flash: user.tabFlash, last: last ? { id: last.id, who: last.author.name } : null },
    { headers: { "Cache-Control": "no-store" } },
  );
}
