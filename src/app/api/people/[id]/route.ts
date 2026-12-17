import { NextResponse } from "next/server";
import { apiUser } from "@/lib/session";
import { db } from "@/lib/db";
import { effectivePresence } from "@/lib/presence";
import { currentStatus } from "@/lib/status";
import { todayAbsences, withAbsence } from "@/lib/absences";

/** Carte de profil (clic sur un avatar) : nom, fonction, e-mail, présence, statut. */
export async function GET(_req: Request, ctx: RouteContext<"/api/people/[id]">) {
  const me = await apiUser();
  if (!me) return NextResponse.json({ error: "Connectez-vous d’abord." }, { status: 401 });
  const { id } = await ctx.params;
  const u = await db.user.findUnique({
    where: { id },
    include: {
      manager: { select: { id: true, name: true, title: true, active: true } },
      reports: { where: { active: true }, select: { id: true, name: true, title: true }, orderBy: { name: "asc" } },
    },
  });
  if (!u || !u.active) return NextResponse.json({ error: "Personne introuvable." }, { status: 404 });
  const status = withAbsence(currentStatus(u), (await todayAbsences([u.id])).get(u.id));
  return NextResponse.json(
    {
      id: u.id,
      name: u.name,
      title: u.title,
      email: u.email,
      color: u.avatarColor,
      presence: effectivePresence(u.id === me.id ? { ...u, lastSeenAt: new Date() } : u),
      status: status.message,
      location: status.locationLabel,
      department: u.department,
      manager: u.manager?.active ? { id: u.manager.id, name: u.manager.name, title: u.manager.title } : null,
      reports: u.reports,
      lastSeen: u.lastSeenAt?.toISOString() ?? null,
      me: u.id === me.id,
      ext: u.phoneExt,
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
