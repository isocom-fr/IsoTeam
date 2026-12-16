/** Heures proposées par « Rappelez-le moi » (heure de Paris), partagées par le menu (heure affichée) et le serveur. */
import { parisDay, parisMidnight } from "@/lib/status";

export type ReminderWhen = "20m" | "1h" | "3h" | "later" | "tomorrow" | "monday";

const WD = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

export function remindTime(when: ReminderWhen, now = new Date()): Date {
  if (when === "20m") return new Date(now.getTime() + 20 * 60_000);
  if (when === "1h") return new Date(now.getTime() + 3600_000);
  if (when === "3h") return new Date(now.getTime() + 3 * 3600_000);
  if (when === "later") {
    // « Plus tard aujourd'hui » : dans 3 heures, arrondi à la demi-heure suivante.
    const t = now.getTime() + 3 * 3600_000;
    return new Date(Math.ceil(t / 1_800_000) * 1_800_000);
  }
  const wd = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Paris", weekday: "short" }).format(now);
  const idx = Math.max(WD.indexOf(wd), 0);
  const days = when === "tomorrow" ? 1 : 7 - idx;
  return new Date(parisMidnight(now, days).getTime() + 9 * 3600_000);
}

/** « Plus tard aujourd'hui » n'a de sens que si l'heure tombe encore aujourd'hui (avant 22 h). */
export function laterTodayAvailable(now = new Date()) {
  const t = remindTime("later", now);
  return parisDay(t) === parisDay(now) && Number(new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Paris", hour: "2-digit", hourCycle: "h23" }).format(t)) < 22;
}

const timeFmt = new Intl.DateTimeFormat("fr-FR", { timeZone: "Europe/Paris", hour: "2-digit", minute: "2-digit" });
const dayTimeFmt = new Intl.DateTimeFormat("fr-FR", { timeZone: "Europe/Paris", weekday: "short", hour: "2-digit", minute: "2-digit" });

/** Heure affichée à droite d'un choix : « 10:35 » aujourd'hui, « lun. 09:00 » sinon. */
export function reminderHint(d: Date, now = new Date()) {
  return parisDay(d) === parisDay(now) ? timeFmt.format(d) : dayTimeFmt.format(d);
}
