/** Fuseau de référence d'Isocom pour la période de tranquillité. */
export const QUIET_TZ = "Europe/Paris";

export type QuietPrefs = { quietEnabled: boolean; quietStart: number; quietEnd: number; quietWeekend: boolean };

const fmt = new Intl.DateTimeFormat("en-GB", { timeZone: QUIET_TZ, weekday: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });

function local(d: Date) {
  const parts = Object.fromEntries(fmt.formatToParts(d).map((p) => [p.type, p.value]));
  return { weekend: parts.weekday === "Sat" || parts.weekday === "Sun", minutes: Number(parts.hour) * 60 + Number(parts.minute) };
}

/** Vrai si l'instant tombe dans la période de tranquillité (plage horaire, éventuellement à cheval sur minuit, ou week-end). */
export function isQuiet(d: Date, p: QuietPrefs) {
  if (!p.quietEnabled) return false;
  const { weekend, minutes } = local(d);
  if (p.quietWeekend && weekend) return true;
  if (p.quietStart === p.quietEnd) return false;
  return p.quietStart < p.quietEnd
    ? minutes >= p.quietStart && minutes < p.quietEnd
    : minutes >= p.quietStart || minutes < p.quietEnd;
}

/** Fin de la période de tranquillité en cours (au quart d'heure près), ou null si l'instant n'est pas en période calme. */
export function quietUntil(now: Date, p: QuietPrefs) {
  if (!isQuiet(now, p)) return null;
  const step = 15 * 60_000;
  let t = new Date(Math.ceil(now.getTime() / step) * step);
  for (let i = 0; i < 4 * 24 * 4 && isQuiet(t, p); i++) t = new Date(t.getTime() + step);
  return t;
}

export const toHHMM = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
export function fromHHMM(v: string) {
  const m = /^(\d{1,2}):(\d{2})$/.exec(v.trim());
  if (!m || Number(m[1]) > 23 || Number(m[2]) > 59) return null;
  return Number(m[1]) * 60 + Number(m[2]);
}
