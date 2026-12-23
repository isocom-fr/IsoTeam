import "server-only";
import { parisMidnight } from "@/lib/status";
import { normSearch, searchWords } from "@/lib/search-norm";

/**
 * Filtres du volet de recherche d'une conversation ou d'un canal (lot D3), lus dans l'adresse :
 * type=messages|fichiers|liens, date=jour|7|30, de=<personne>, pj=1 (avec pièce jointe), mention=1 (m'a mentionné).
 * Les mêmes noms de champs servent pour les messages de canal et de conversation.
 */
export function scopedFilters(url: URL, me: { name: string }) {
  const p = url.searchParams;
  const q = (p.get("q") ?? "").trim().slice(0, 100);
  const words = searchWords(q);
  const type = p.get("type");
  const date = p.get("date");
  const de = p.get("de") ?? "";
  const pj = p.get("pj") === "1";
  const mention = p.get("mention") === "1";
  const now = new Date();
  const from = date === "jour" ? parisMidnight(now, 0) : date === "7" ? new Date(now.getTime() - 7 * 86400_000) : date === "30" ? new Date(now.getTime() - 30 * 86400_000) : null;
  const filtering = !!(type || from || de || pj || mention);
  const and: Record<string, unknown>[] = words.map((w) => ({ OR: [{ searchText: { contains: w } }, { files: { some: { searchText: { contains: w } } } }] }));
  if (type === "fichiers" || pj) and.push({ files: { some: {} } });
  if (type === "liens") and.push({ OR: [{ body: { contains: "http" } }, { html: { contains: "href=" } }] });
  if (mention) and.push({ searchText: { contains: normSearch(`@${me.name}`) } });
  return {
    /** Recherche possible : 2 caractères au moins, ou un filtre seul (ex. tous les fichiers) */
    ok: (q.length >= 2 && words.length > 0) || filtering,
    words,
    from,
    where: { ...(de ? { authorId: de } : {}), AND: and },
  };
}

/** Auteurs proposés par le filtre « Personne » (?personnes=1). */
export type Author = { id: string; name: string };
