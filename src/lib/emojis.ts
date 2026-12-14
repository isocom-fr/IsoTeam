/** Outils de texte : liens GIF et version texte des messages (le catalogue d'émojis est dans emoji.ts). */

const GIF_HOST_RE = /^static\d*\.klipy\.com$/;

/** Lien de GIF affichable en ligne : https, hôte exact du CDN KLIPY, image .gif ou .webp. */
export function isGifUrl(value: string) {
  let u: URL;
  try {
    u = new URL(value);
  } catch {
    return false;
  }
  return u.protocol === "https:" && !u.username && !u.port && GIF_HOST_RE.test(u.hostname) && /\.(?:gif|webp)$/i.test(u.pathname);
}

/** Texte lisible d'un message pour les aperçus et les e-mails : les liens GIF deviennent « [GIF] ». */
export function plainText(body: string) {
  return body
    .split("\n")
    .map((l) => (isGifUrl(l.trim()) ? "[GIF]" : l))
    .join("\n")
    .trim();
}
