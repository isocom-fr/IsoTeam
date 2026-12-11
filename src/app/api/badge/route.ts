import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { db } from "@/lib/db";
import { badgeCount } from "@/lib/badge";
import { getDevicePolicies, wantsDevice } from "@/lib/device-policy";

/**
 * Compteur de non-lus pour la pastille de l'onglet : GET /api/badge
 * → { total, tab, icon } ; tab / icon = false si l'administrateur a coupé le canal ou si la personne l'a désactivé.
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
  return NextResponse.json({ total, tab, icon }, { headers: { "Cache-Control": "no-store" } });
}
