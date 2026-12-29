import { htmlToText } from "@/lib/rich";

/**
 * Texte écrit par l'auteur, sans les passages cités ou transférés (audit du 28/12/2026) : citer « @canal » ou un nom
 * ne doit pas prévenir ces personnes une seconde fois. Les citations sont toujours des <blockquote> (réponse, transfert).
 */
export function ownText(m: { body: string; html?: string | null }) {
  if (!m.html || !m.html.includes("<blockquote")) return m.body;
  let depth = 0;
  let out = "";
  for (const part of m.html.split(/(<\/?blockquote[^>]*>)/i)) {
    if (/^<blockquote/i.test(part)) depth++;
    else if (/^<\/blockquote/i.test(part)) depth = Math.max(0, depth - 1);
    else if (depth === 0) out += part;
  }
  return htmlToText(out);
}
