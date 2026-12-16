/** Liens d'un message (onglet Fichiers › Liens d'un canal). Sans dépendance serveur : utilisé aussi par scripts/index-links.ts. */
const URL_RE = /https?:\/\/[^\s<>"')\]]+/gi;

/**
 * Index des liens d'un message (onglet Fichiers › Liens) : adresses du texte et des liens HTML, avec le texte du lien
 * comme titre s'il diffère de l'adresse. Les GIF (images) ne sont pas des liens partagés.
 */
export function extractLinks(html: string | null, body: string) {
  const out = new Map<string, string | null>();
  if (html) {
    for (const m of html.matchAll(/<a [^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi)) {
      const url = m[1].replace(/&amp;/g, "&");
      if (!/^https?:/i.test(url)) continue;
      const text = m[2].replace(/<[^>]+>/g, "").trim();
      out.set(url, text && text !== url ? text.slice(0, 200) : null);
    }
  }
  for (const l of body.split("\n")) {
    if (/^https?:\/\/\S+\.(gif|webp)(\?\S*)?$/i.test(l.trim()) || /klipy/i.test(l)) continue;
    for (const m of l.matchAll(URL_RE)) if (!out.has(m[0])) out.set(m[0].replace(/[.,;:!?]+$/, ""), null);
  }
  return [...out]
    .filter(([url]) => !/klipy\.com|static\.klipy/i.test(url))
    .slice(0, 50)
    .map(([url, title]) => ({ url: url.slice(0, 2000), title }));
}

