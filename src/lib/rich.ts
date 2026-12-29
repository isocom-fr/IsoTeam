import sanitizeHtml from "sanitize-html";
import { isGifUrl } from "@/lib/emojis";
import { COLOR_RE, HIGHLIGHT_RE, SIZE_RE } from "@/lib/rich-styles";

/** Limites : le texte brut garde la limite historique, le HTML laisse de la place au balisage. */
export const MAX_TEXT = 4000;
export const MAX_HTML = 20000;

const MENTION_ID_RE = /^(?:[a-z0-9]{6,40}|@canal|@equipe|group:[a-z0-9]{6,40})$/;

/** colspan / rowspan : entiers de 2 à 20, sinon retirés. */
function spans(a: sanitizeHtml.Attributes): sanitizeHtml.Attributes {
  const out: sanitizeHtml.Attributes = {};
  for (const k of ["colspan", "rowspan"]) {
    const n = Number(a[k]);
    if (Number.isInteger(n) && n > 1 && n <= 20) out[k] = String(n);
  }
  return out;
}

/**
 * Liste blanche stricte : tout ce qui n'y figure pas est retiré (balises, attributs, styles, scripts).
 * Liens : http, https et mailto seulement, ouverts dans un nouvel onglet.
 * Images : uniquement les GIF servis par KLIPY. Mentions : <span data-type="mention">.
 */
const OPTIONS: sanitizeHtml.IOptions = {
  allowedTags: [
    "p", "br", "strong", "b", "em", "i", "u", "s", "strike", "code", "pre", "blockquote", "ul", "ol", "li", "a", "h1", "h2", "h3", "span", "img",
    "sup", "sub", "hr", "table", "thead", "tbody", "tr", "th", "td",
  ],
  allowedAttributes: {
    a: ["href", "target", "rel"],
    span: ["data-type", "data-id", "data-label", "style"],
    img: ["src", "alt"],
    ol: ["start"],
    // Cellules fusionnées par l'éditeur (nombres seulement, vérifiés plus bas) ; aucun style libre.
    th: ["colspan", "rowspan"],
    td: ["colspan", "rowspan"],
  },
  // Mise en forme de l'éditeur : seulement les couleurs et tailles de la barre (voir rich-styles).
  allowedStyles: { span: { color: [COLOR_RE], "background-color": [HIGHLIGHT_RE], "font-size": [SIZE_RE] } },
  allowedSchemes: ["http", "https", "mailto"],
  allowedSchemesAppliedToAttributes: ["href", "src"],
  allowProtocolRelative: false,
  disallowedTagsMode: "discard",
  transformTags: {
    b: "strong",
    i: "em",
    strike: "s",
    a: (tagName, attribs) => ({ tagName, attribs: { href: attribs.href ?? "", target: "_blank", rel: "noopener noreferrer nofollow" } }),
    span: (tagName, attribs): sanitizeHtml.Tag => {
      // Mentions et mise en forme (couleur, surlignage, taille) gardent leurs attributs vérifiés.
      if (attribs["data-type"] === "mention" && MENTION_ID_RE.test(attribs["data-id"] ?? "")) {
        return { tagName, attribs: { "data-type": "mention", "data-id": attribs["data-id"], "data-label": (attribs["data-label"] ?? "").slice(0, 80) } };
      }
      if (attribs.style) return { tagName, attribs: { style: attribs.style } };
      // Un <span> ordinaire perd ses attributs. Le nom reste « span » : sanitize-html ferme chaque balise avec le
      // dernier nom transformé, et un autre nom cassait la fermeture des mentions qui suivaient.
      return { tagName, attribs: {} };
    },
    th: (tagName, attribs) => ({ tagName, attribs: spans(attribs) }),
    td: (tagName, attribs) => ({ tagName, attribs: spans(attribs) }),
    ol: (tagName, attribs): sanitizeHtml.Tag => {
      const start = Number(attribs.start);
      const kept: sanitizeHtml.Attributes = Number.isInteger(start) && start > 1 && start < 10000 ? { start: String(start) } : {};
      return { tagName, attribs: kept };
    },
  },
  exclusiveFilter: (frame) => frame.tag === "img" && !isGifUrl(frame.attribs.src ?? ""),
};

export function sanitizeRich(html: string) {
  // Les paragraphes vides en fin de message (Entrée en trop) sont retirés.
  // Boucle et non expression régulière : des milliers d'espaces ou de paragraphes vides bloquaient le serveur 2 s (audit du 28/12/2026).
  let clean = sanitizeHtml(html, OPTIONS).trim();
  while (clean.endsWith("</p>")) {
    const at = clean.lastIndexOf("<p>");
    if (at < 0 || !/^(?:<br\s*\/?>)?$/.test(clean.slice(at + 3, -4).trim())) break;
    clean = clean.slice(0, at).trimEnd();
  }
  return clean;
}

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', "#39": "'", apos: "'", nbsp: " " };

function decode(s: string) {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z0-9]+);/gi, (m, e: string) => {
    if (e[0] === "#") {
      const code = e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(code) && code > 0 && code < 0x110000 ? String.fromCodePoint(code) : "";
    }
    return ENTITIES[e.toLowerCase()] ?? m;
  });
}

/**
 * Texte brut d'un HTML déjà nettoyé : utilisé pour la recherche, les mentions, les e-mails et les aperçus.
 * Les GIF redeviennent leur adresse sur une ligne à part, comme dans les messages en texte brut.
 */
export function htmlToText(clean: string) {
  const text = clean
    .replace(/<\/p>\s*<\/li>/gi, "</li>")
    .replace(/<img[^>]*\ssrc="([^"]*)"[^>]*>/gi, (_, src: string) => `\n${src}\n`)
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<li[^>]*>/gi, "• ")
    // Tableaux : une ligne par rangée, cellules séparées par « | » (recherche et e-mails).
    .replace(/<\/p>\s*<\/(td|th)>/gi, "</$1>")
    .replace(/<\/(td|th)>\s*(?=<(td|th)\b)/gi, " | ")
    .replace(/<\/tr>/gi, "\n")
    .replace(/<hr\s*\/?>/gi, "\n———\n")
    .replace(/<\/(p|li|h1|h2|h3|blockquote|pre)>/gi, "\n")
    .replace(/<[^>]+>/g, "");
  return decode(text)
    .split("\n")
    .map((l) => l.trimEnd())
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** Vrai si le HTML ne porte aucune mise en forme : le message est alors stocké en texte brut. */
function isPlain(clean: string) {
  const withoutMentions = clean.replace(/<span data-type="mention"[^>]*>|<\/span>/g, "");
  return !/<(?!\/?(p|br|img)\b)[^>]+>/i.test(withoutMentions);
}

/**
 * Prépare le contenu d'un message reçu du navigateur.
 * - `html` (éditeur riche) : nettoyé, puis texte brut dérivé côté serveur (on ne fait jamais confiance au texte envoyé).
 * - sinon `body` (texte brut, anciens clients et API).
 */
export function prepareContent(input: { html?: string | null; body?: string | null }): { body: string; html: string | null } | { error: string } {
  const raw = input.html?.trim();
  if (raw) {
    if (raw.length > MAX_HTML * 2) return { error: "Message trop long." };
    const clean = sanitizeRich(raw);
    const body = htmlToText(clean);
    if (body.length > MAX_TEXT) return { error: "4 000 caractères maximum." };
    if (clean.length > MAX_HTML) return { error: "Message trop long." };
    return { body, html: body && !isPlain(clean) ? clean : null };
  }
  const body = (input.body ?? "").trim();
  if (body.length > MAX_TEXT) return { error: "4 000 caractères maximum." };
  return { body, html: null };
}

function esc(s: string) {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

/** Contenu initial de l'éditeur pour modifier un message en texte brut (les GIF sont gérés à part). */
export function textToHtml(text: string) {
  return text
    .split(/\n{2,}/)
    .map((p) => `<p>${esc(p).replace(/\n/g, "<br>")}</p>`)
    .join("");
}

/** Contenu à charger dans l'éditeur pour modifier un message : texte (ou HTML) sans les GIF, et GIF à part. */
export function editSource(m: { body: string; html: string | null }) {
  const gifs = m.body.split("\n").map((l) => l.trim()).filter(isGifUrl);
  if (m.html) return { html: sanitizeRich(m.html).replace(/<p>\s*<img[^>]*>\s*<\/p>|<img[^>]*>/g, ""), gifs };
  const text = m.body.split("\n").filter((l) => !isGifUrl(l.trim())).join("\n").trim();
  return { html: text ? textToHtml(text) : "", gifs };
}
