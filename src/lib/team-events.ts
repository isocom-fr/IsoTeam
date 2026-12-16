import "server-only";
import { db } from "@/lib/db";

/** Journal des membres d'une équipe (onglet « Historique » des paramètres) : ne bloque jamais l'action d'origine. */
export type TeamEventKind = "added" | "removed" | "left" | "joined" | "owner" | "member";

export async function logTeamEvents(events: { teamId: string; actorId: string | null; targetId: string; kind: TeamEventKind }[]) {
  if (!events.length) return;
  try {
    await db.teamEvent.createMany({ data: events });
  } catch (e) {
    console.error("Journal d'équipe :", e);
  }
}
