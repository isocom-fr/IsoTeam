import { NextResponse } from "next/server";
import { apiUser } from "@/lib/session";
import { db } from "@/lib/db";
import { effectivePresence } from "@/lib/presence";

/** Présence de plusieurs personnes : GET /api/presence?ids=a,b,c (200 au plus). */
export async function GET(req: Request) {
  const me = await apiUser();
  if (!me) return NextResponse.json({ error: "Connectez-vous d’abord." }, { status: 401 });
  const ids = [...new Set((new URL(req.url).searchParams.get("ids") ?? "").split(",").filter((s) => /^[a-z0-9]{6,40}$/.test(s)))].slice(0, 200);
  if (ids.length === 0) return NextResponse.json({});
  const users = await db.user.findMany({ where: { id: { in: ids } }, select: { id: true, presence: true, presenceExpiresAt: true, lastSeenAt: true, active: true } });
  const now = Date.now();
  // La personne qui demande utilise IsoTeams en ce moment : sa propre pastille ne peut pas être « Hors ligne ».
  const seen = (u: (typeof users)[number]) => (u.id === me.id ? { ...u, lastSeenAt: new Date(now) } : u);
  return NextResponse.json(Object.fromEntries(users.map((u) => [u.id, u.active ? effectivePresence(seen(u), now) : "offline"])), {
    headers: { "Cache-Control": "no-store" },
  });
}
