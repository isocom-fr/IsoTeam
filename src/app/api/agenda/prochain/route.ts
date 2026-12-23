import { NextResponse } from "next/server";
import { apiUser } from "@/lib/session";
import { nextEvent } from "@/lib/agenda-feed";
import { parisDay } from "@/lib/status";

/** GET → { event } : prochain événement avec horaire (en cours ou à venir sur 7 jours), pour la barre du haut. */
export async function GET() {
  const user = await apiUser();
  if (!user) return NextResponse.json({ error: "Connectez-vous d’abord." }, { status: 401 });
  const e = await nextEvent(user.id, new Date(), user.homeHiddenCalendars ?? []).catch(() => null);
  const event = e
    ? { title: e.title, start: e.start.toISOString(), end: e.end.toISOString(), meetUrl: e.meetUrl, day: parisDay(e.start), color: e.color }
    : null;
  return NextResponse.json({ event }, { headers: { "Cache-Control": "no-store" } });
}
