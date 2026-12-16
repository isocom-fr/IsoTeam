/** Libellé relatif du prochain événement (barre du haut). Pur : testable. */
const TZ = "Europe/Paris";
const time = new Intl.DateTimeFormat("fr-FR", { timeZone: TZ, hour: "2-digit", minute: "2-digit" });
const weekday = new Intl.DateTimeFormat("fr-FR", { timeZone: TZ, weekday: "short" });
const dayKey = new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" });

/** « En cours », « dans 25 min », « à 14:00 », « demain 09:30 », « jeu. 14:00 ». */
export function whenLabel(start: Date, end: Date, now: Date) {
  if (start <= now && now < end) return "En cours";
  const min = Math.round((start.getTime() - now.getTime()) / 60_000);
  if (min <= 1) return "Maintenant";
  if (min < 60) return `dans ${min} min`;
  const d = dayKey.format(start);
  if (d === dayKey.format(now)) return `à ${time.format(start)}`;
  if (d === dayKey.format(new Date(now.getTime() + 86_400_000))) return `demain ${time.format(start)}`;
  return `${weekday.format(start)} ${time.format(start)}`;
}

