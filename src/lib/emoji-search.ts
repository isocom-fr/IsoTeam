import { EMOJI_CATEGORIES, type EmojiCategory } from "@/lib/emoji-data";

/** Catalogue complet (mots-clés) et recherche d'émojis : chargés seulement par le sélecteur (audit du 23/12/2026). */
export { EMOJI_CATEGORIES, type EmojiCategory };

const normalize = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

export function searchEmojis(q: string, limit = 96) {
  const n = normalize(q.trim());
  if (!n) return [];
  const out: string[] = [];
  for (const c of EMOJI_CATEGORIES) for (const [e, k] of c.items) {
    const kn = normalize(k);
    if (kn.split(" ").some((w) => w.startsWith(n)) || kn.includes(n)) out.push(e);
  }
  return [...new Set(out)].slice(0, limit);
}
