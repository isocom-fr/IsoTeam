export function slugify(input: string) {
  return (
    input
      .normalize("NFKD")
      .replace(/[̀-ͯ]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 48) || "item"
  );
}

export function initials(name: string) {
  const parts = name.trim().split(/\s+/);
  return ((parts[0]?.[0] ?? "") + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase();
}

export function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} o`;
  const units = ["Ko", "Mo", "Go"];
  let v = bytes / 1024;
  let i = 0;
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024;
    i++;
  }
  return `${v.toFixed(v < 10 ? 1 : 0).replace(".", ",")} ${units[i]}`;
}

const rtf = new Intl.RelativeTimeFormat("fr", { numeric: "auto" });

/** Toutes les dates affichées sont en heure de Paris, côté serveur (UTC) comme côté navigateur. */
export const TIME_ZONE = "Europe/Paris";
const fmt = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("fr-FR", { timeZone: TIME_ZONE, ...o });
const F_TIME = fmt({ hour: "2-digit", minute: "2-digit" });
const F_WEEKDAY = fmt({ weekday: "long" });
const F_DAYMONTH = fmt({ day: "2-digit", month: "2-digit" });
const F_DATE = fmt({ day: "2-digit", month: "2-digit", year: "numeric" });
const F_SHORT = fmt({ day: "numeric", month: "short", year: "numeric" });
const F_LONGDAY = fmt({ weekday: "long", day: "numeric", month: "long" });
const F_PARTS = fmt({ year: "numeric", month: "2-digit", day: "2-digit" });

/** Jour calendaire à Paris, sous forme de nombre de jours (pour comparer « aujourd'hui », « hier »…). */
export function parisDayNumber(date: Date) {
  const p = Object.fromEntries(F_PARTS.formatToParts(date).map((x) => [x.type, x.value]));
  return Math.round(Date.UTC(+p.year, +p.month - 1, +p.day) / 86400000);
}
const parisYear = (date: Date) => F_PARTS.formatToParts(date).find((x) => x.type === "year")!.value;

/** Formatage en heure de Paris avec des options libres (toLocaleString de remplacement). */
export function formatParis(date: Date, o: Intl.DateTimeFormatOptions) {
  return fmt(o).format(date);
}

export function timeAgo(date: Date, now = new Date()) {
  const diff = (date.getTime() - now.getTime()) / 1000;
  const abs = Math.abs(diff);
  if (abs < 60) return "à l’instant";
  if (abs < 3600) return rtf.format(Math.round(diff / 60), "minute");
  if (abs < 86400) return rtf.format(Math.round(diff / 3600), "hour");
  if (abs < 86400 * 7) return rtf.format(Math.round(diff / 86400), "day");
  return F_SHORT.format(date);
}

export function formatTime(date: Date) {
  return F_TIME.format(date);
}

export function dayLabel(date: Date, now = new Date()) {
  const days = parisDayNumber(now) - parisDayNumber(date);
  if (days === 0) return "Aujourd’hui";
  if (days === 1) return "Hier";
  if (days < 7) return F_WEEKDAY.format(date);
  return F_LONGDAY.format(date);
}

export type FileKind = "image" | "pdf" | "text" | "sheet" | "slides" | "archive" | "other";

export function fileKind(mime: string, name: string): FileKind {
  const ext = name.split(".").pop()?.toLowerCase() ?? "";
  if (mime.startsWith("image/")) return "image";
  if (mime === "application/pdf") return "pdf";
  if (["csv", "xlsx", "xls", "ods"].includes(ext)) return "sheet";
  if (["ppt", "pptx", "key", "odp"].includes(ext)) return "slides";
  if (["zip", "gz", "tar", "rar", "7z"].includes(ext)) return "archive";
  if (mime.startsWith("text/") || ["md", "txt", "json", "log", "docx", "doc"].includes(ext)) return "text";
  return "other";
}

export const TEAM_COLORS = ["#1E304F", "#F2535F", "#E7711B", "#2A4470", "#B9403B", "#3E7C6B", "#7A4E9C", "#2B6CB0"];
/** Couleurs des avatars : la même palette que les équipes, définie une seule fois (audit du 23/12/2026). */
export const AVATAR_COLORS = TEAM_COLORS;
/** Couleur tirée au hasard dans une palette. */
export const randomColor = (palette: readonly string[] = TEAM_COLORS) => palette[Math.floor(Math.random() * palette.length)];

/** Format court façon messagerie : "12:16" aujourd'hui, "lundi 16:30" cette semaine, "26/11 11:13" sinon (heure de Paris). */
export function chatDate(date: Date, now = new Date()) {
  const time = F_TIME.format(date);
  const days = parisDayNumber(now) - parisDayNumber(date);
  if (days === 0) return time;
  if (days === 1) return `hier ${time}`;
  if (days < 7) return `${F_WEEKDAY.format(date)} ${time}`;
  if (parisYear(date) === parisYear(now)) return `${F_DAYMONTH.format(date)} ${time}`;
  return F_DATE.format(date);
}

/** Date courte pour les listes : "12:16" aujourd'hui, "02/12" sinon, "13/05/2025" une autre année (heure de Paris). */
export function listDate(date: Date, now = new Date()) {
  if (parisDayNumber(date) === parisDayNumber(now)) return F_TIME.format(date);
  if (parisYear(date) === parisYear(now)) return F_DAYMONTH.format(date);
  return F_DATE.format(date);
}

/**
 * Chemin interne sûr pour une redirection (audit du 23/12/2026) : commence par « / », mais ni « // » ni « /\ »
 * (lus comme un autre site par le navigateur), sans retour à la ligne ni tabulation ; sinon `fallback`.
 */
export function safeInternalPath(v: string, fallback: string) {
  return /^\/(?![\/\\])/.test(v) && !/[\r\n\t\\]/.test(v) ? v : fallback;
}
