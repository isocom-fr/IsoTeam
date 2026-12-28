import { NextResponse } from "next/server";
import { apiUser } from "@/lib/session";
import { db } from "@/lib/db";
import { effectivePresence } from "@/lib/presence";
import { todayAbsences } from "@/lib/absences";
import { isAway } from "@/lib/absence-rules";

/** Présence de plusieurs personnes : GET /api/presence?ids=a,b,c (200 au plus). */
export async function GET(req: Request) {
  const me = await apiUser();
  if (!me) return NextResponse.json({ error: "Connectez-vous d’abord." }, { status: 401 });
  const ids = [...new Set((new URL(req.url).searchParams.get("ids") ?? "").split(",").filter((s) => /^[a-z0-9]{6,40}$/.test(s)))].slice(0, 200);
  if (ids.length === 0) return NextResponse.json({});
  const [users, absences] = await Promise.all([
    db.user.findMany({ where: { id: { in: ids } }, select: { id: true, presence: true, presenceExpiresAt: true, lastSeenAt: true, active: true } }),
    todayAbsences(ids),
  ]);
  const now = Date.now();
  // La personne qui demande utilise IsoTeams en ce moment : sa propre pastille ne peut pas être « Hors ligne ».
  const seen = (u: (typeof users)[number]) => (u.id === me.id ? { ...u, lastSeenAt: new Date(now) } : u);
  // « Absent du bureau » (lot L2) : absence planifiée en cours aujourd'hui (le télétravail ne compte pas).
  // Clé à part, « _ooo », pour que les onglets ouverts avant cette version continuent de lire la réponse.
  const ooo = users.filter((u) => u.active && absences.has(u.id) && isAway(absences.get(u.id)!.kind)).map((u) => u.id);
  return NextResponse.json({ ...Object.fromEntries(users.map((u) => [u.id, u.active ? effectivePresence(seen(u), now) : "offline"])), _ooo: ooo }, {
    headers: { "Cache-Control": "no-store" },
  });
}
