import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { db } from "@/lib/db";
import { badgeCount } from "@/lib/badge";
import { getDevicePolicies, wantsDevice } from "@/lib/device-policy";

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
  const total = tab || icon ? (await badgeCount(user)).total : 0;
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
