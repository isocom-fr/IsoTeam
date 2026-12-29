import "server-only";

/**
 * Dimensions d'une image envoyée (audit du 28/12/2026) : un fichier de quelques Ko peut se déplier en milliards de points
 * et figer le téléphone de tous ceux qui l'affichent. Seul l'en-tête est lu. Renvoie le message d'erreur, ou null.
 */
export async function imageSizeError(data: Buffer, maxSide: number): Promise<string | null> {
  // Bibliothèque fournie par Next.js ; si elle ne se charge pas sur le serveur, l'envoi reste possible sans ce contrôle.
  const sharp = await import("sharp").then((x) => x.default).catch((e) => (console.error("[images] sharp indisponible", e), null));
  if (!sharp) return null;
  const m = await sharp(data, { limitInputPixels: false }).metadata().catch(() => null);
  if (!m?.width || !m.height) return "Cette image est illisible.";
  return m.width > maxSide || m.height > maxSide ? `Image trop grande (${maxSide} points de côté au plus).` : null;
}
