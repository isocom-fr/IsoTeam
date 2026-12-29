import { formatParis } from "@/lib/utils";
import { htmlToText } from "@/lib/rich";
import { fileLine, MAX_REPLY } from "@/lib/mcp/rules";
import { appUrl } from "@/lib/mail/template";

/** Date et heure de Paris, lisibles. */
export const paris = (d: Date) => formatParis(d, { weekday: "short", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
export const parisDate = (d: Date) => formatParis(d, { weekday: "short", day: "2-digit", month: "2-digit", year: "numeric" });

/** Texte d'un message : citations précédées de « > », mentions et mise en forme retirées. */
export function messageText(m: { body: string; html: string | null }) {
  if (!m.html) return m.body.trim();
  const withQuotes = m.html.replace(/<blockquote[^>]*>([\s\S]*?)<\/blockquote>/gi, (_, inner: string) =>
    `<p>${htmlToText(inner).split("\n").filter(Boolean).map((l) => `&gt; ${l}`).join("<br>")}</p>`,
  );
  return htmlToText(withQuotes);
}

/** Sur une seule ligne : un nom ou un titre ne peut pas imiter l'en-tête d'un autre message. */
export const oneLine = (s: string) => s.replace(/\s+/g, " ").trim();
/**
 * Texte écrit par une personne : chaque ligne commence par « | ». Sans cette marque, un message contenant « --- » et un faux
 * en-tête passait pour le message d'un autre (audit du 28/12/2026).
 */
export const quoted = (s: string) => s.split(/\r\n|\r|\n|\u2028|\u2029/).map((l) => `| ${l}`).join("\n");

/** Assemble des blocs sans dépasser `max` caractères ; `keep` : côté gardé (les plus récents sont au début ou à la fin). */
export function fit(blocks: string[], keep: "start" | "end", max = MAX_REPLY - 2000) {
  const order = keep === "start" ? blocks : [...blocks].reverse();
  let size = 0;
  let n = 0;
  for (const b of order) {
    size += b.length + 9;
    if (size > max && n > 0) break;
    n++;
  }
  return { blocks: keep === "start" ? blocks.slice(0, n) : blocks.slice(blocks.length - n), cut: blocks.length - n };
}

type Reac = { emoji: string; user: { name: string } };
export function reactionsLine(reactions: Reac[]) {
  if (!reactions.length) return "";
  const by = new Map<string, string[]>();
  for (const r of reactions) by.set(r.emoji, [...(by.get(r.emoji) ?? []), r.user.name]);
  return `Réactions : ${[...by].map(([e, names]) => `${e} ${names.length} (${names.join(", ")})`).join(" · ")}`;
}

export function filesLine(files: { id: string; name: string; size: number }[]) {
  if (!files.length) return "";
  return `Fichiers (non transmis) : ${files.map((f) => fileLine({ ...f, name: oneLine(f.name) }, `${appUrl()}/api/files/${f.id}`)).join(" ; ")}`;
}

export type MsgView = {
  id: string;
  createdAt: Date;
  editedAt?: Date | null;
  author: { name: string };
  body: string;
  html: string | null;
  subject?: string | null;
  headline?: string | null;
  important?: boolean;
  reactions: Reac[];
  files: { id: string; name: string; size: number }[];
  replies?: number;
  where?: string;
  /** Transféré depuis un canal que l'agent ne doit pas voir */
  hidden?: boolean;
};

/** Bloc lisible d'un message : en-tête (identifiant, date de Paris, auteur), texte, réactions, fichiers. */
export function messageBlock(m: MsgView) {
  const head = `[${m.id}] ${paris(m.createdAt)} · ${oneLine(m.author.name)}${m.where ? ` · ${oneLine(m.where)}` : ""}${m.important ? " · IMPORTANT" : ""}${m.editedAt ? " (modifié)" : ""}`;
  if (m.hidden) return `${head}\n(Message transféré depuis un canal exclu des agents IA : contenu non transmis.)`;
  const title = m.headline || m.subject;
  return [head, title ? `Objet : ${oneLine(title)}` : "", messageText(m) ? quoted(messageText(m)) : "(sans texte)", reactionsLine(m.reactions), filesLine(m.files), m.replies ? `${m.replies} réponse${m.replies > 1 ? "s" : ""} (get_thread)` : ""]
    .filter(Boolean)
    .join("\n");
}

export const joinBlocks = (blocks: string[]) => blocks.join("\n\n---\n\n");
