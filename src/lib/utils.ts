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

export function timeAgo(date: Date, now = new Date()) {
  const diff = (date.getTime() - now.getTime()) / 1000;
  const abs = Math.abs(diff);
  if (abs < 60) return "à l’instant";
  if (abs < 3600) return rtf.format(Math.round(diff / 60), "minute");
  if (abs < 86400) return rtf.format(Math.round(diff / 3600), "hour");
  if (abs < 86400 * 7) return rtf.format(Math.round(diff / 86400), "day");
  return date.toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric" });
}

export function formatTime(date: Date) {
  return date.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
}

export function dayLabel(date: Date, now = new Date()) {
  const d = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const n = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const days = Math.round((n.getTime() - d.getTime()) / 86400000);
  if (days === 0) return "Aujourd’hui";
  if (days === 1) return "Hier";
  if (days < 7) return date.toLocaleDateString("fr-FR", { weekday: "long" });
  return date.toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" });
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

export const TEAM_COLORS = ["#1E3151", "#EB6A65", "#E7711B", "#2A4470", "#B9403B", "#3E7C6B", "#7A4E9C", "#2B6CB0"];

/** Format court façon messagerie : "12:16" aujourd'hui, "lundi 16:30" cette semaine, "26/11 11:13" sinon. */
export function chatDate(date: Date, now = new Date()) {
  const time = date.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
  const d0 = new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
  const n0 = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const days = Math.round((n0 - d0) / 86400000);
  if (days === 0) return time;
  if (days === 1) return `hier ${time}`;
  if (days < 7) return `${date.toLocaleDateString("fr-FR", { weekday: "long" })} ${time}`;
  if (date.getFullYear() === now.getFullYear()) return `${date.toLocaleDateString("fr-FR", { day: "2-digit", month: "2-digit" })} ${time}`;
  return date.toLocaleDateString("fr-FR");
}

/** Date courte pour les listes : "12:16" aujourd'hui, "02/12" sinon, "13/05/2025" une autre année. */
export function listDate(date: Date, now = new Date()) {
  const sameDay = date.toDateString() === now.toDateString();
  if (sameDay) return date.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
  if (date.getFullYear() === now.getFullYear()) return date.toLocaleDateString("fr-FR", { day: "2-digit", month: "2-digit" });
  return date.toLocaleDateString("fr-FR");
}

export const REACTIONS = ["👍", "❤️", "😆", "😮", "😢", "🙏"] as const;
