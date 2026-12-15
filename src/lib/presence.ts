/** Présence façon Teams : choisie par la personne, ou calculée d'après sa dernière activité dans IsoTeams. */
export const PRESENCES = {
  available: { label: "Disponible", color: "#6bb700" },
  busy: { label: "Occupé", color: "#c4314b" },
  dnd: { label: "Ne pas déranger", color: "#c4314b" },
  brb: { label: "De retour bientôt", color: "#f8d22a" },
  away: { label: "Absent", color: "#f8d22a" },
  offline: { label: "Hors ligne", color: "#8a8886" },
} as const;
export type PresenceKey = keyof typeof PRESENCES;

/** Valeurs qu'une personne peut choisir (null = automatique). */
export const CHOOSABLE: PresenceKey[] = ["available", "busy", "dnd", "brb", "away", "offline"];

/** Activité récente : moins de 3 min = Disponible, moins de 30 min = Absent, au-delà = Hors ligne. */
const ACTIVE_MS = 3 * 60_000;
const AWAY_MS = 30 * 60_000;

/** État choisi encore valable (pas de durée, ou durée pas encore écoulée). */
export function chosenPresence(u: { presence: string | null; presenceExpiresAt?: Date | null }, now = Date.now()) {
  if (!u.presence) return null;
  if (u.presenceExpiresAt && u.presenceExpiresAt.getTime() <= now) return null;
  return u.presence as PresenceKey;
}

export function effectivePresence(u: { presence: string | null; presenceExpiresAt?: Date | null; lastSeenAt: Date | null }, now = Date.now()): PresenceKey {
  const seen = u.lastSeenAt ? now - u.lastSeenAt.getTime() : Infinity;
  const auto: PresenceKey = seen < ACTIVE_MS ? "available" : seen < AWAY_MS ? "away" : "offline";
  // Un état dont la durée est écoulée est ignoré : retour à l'état automatique.
  const chosen = chosenPresence(u, now);
  if (!chosen || chosen === "available" || !(chosen in PRESENCES)) return auto;
  // Occupé, Ne pas déranger, De retour bientôt : seulement tant que la personne est là ; sinon Hors ligne.
  if (chosen === "offline" || chosen === "away") return chosen;
  return auto === "offline" ? "offline" : chosen;
}

/** « En train d'écrire » : prénoms des autres membres dont la frappe date de moins de 8 secondes. */
export function typingNames(members: { userId: string; typingAt: Date | null; user: { name: string } }[], viewerId: string, now = Date.now()) {
  return members.filter((m) => m.userId !== viewerId && m.typingAt && now - m.typingAt.getTime() < 8000).map((m) => m.user.name.split(" ")[0]);
}

/** Durées proposées au choix d'un état, comme dans Teams. */
export const PRESENCE_DURATIONS = [
  ["never", "Toujours"],
  ["30m", "30 minutes"],
  ["1h", "1 heure"],
  ["2h", "2 heures"],
  ["today", "Aujourd’hui"],
  ["week", "Cette semaine"],
] as const;
export type PresenceDuration = (typeof PRESENCE_DURATIONS)[number][0];
