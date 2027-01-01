import "server-only";
import { createHash } from "node:crypto";
import { getStorage, thumbKey, THUMB_WIDTHS } from "@/lib/storage";

/**
 * Envoi d'un fichier déposé par une personne (audit du 28/12/2026), commun aux canaux, conversations et tâches :
 * - HTML, XML et SVG toujours téléchargés, jamais ouverts sur notre domaine (un SVG peut contenir du code qui agirait
 *   avec la session de la personne) ; les vignettes <img> s'affichent quand même, un navigateur n'y exécute rien ;
 * - ETag et 304 : une image déjà reçue n'est pas renvoyée ;
 * - lecture partielle (Range), nécessaire aux vidéos sur iPhone ;
 * - ?largeur= : vignette allégée d'une image, calculée une seule fois puis gardée dans le stockage. Elle n'est lisible que
 *   par ces routes, après le même contrôle des droits que l'original.
 */
const RISKY = /html|xml|svg|javascript/i;
const THUMBABLE = /^image\/(jpeg|png|webp|avif)$/i;

/** En-tête réservé à ces routes : next.config.ts ne leur applique pas la politique globale, qui remplacerait celle-ci. */
const fileCsp = (mime: string) =>
  mime === "application/pdf"
    ? "frame-ancestors 'self'" // le lecteur PDF du navigateur ne s'ouvre pas partout dans un bac à sable
    : "default-src 'none'; img-src 'self' data:; media-src 'self'; style-src 'unsafe-inline'; frame-ancestors 'self'; sandbox";

/** Plage demandée (« bytes=0-99 », « bytes=100- », « bytes=-50 »), null si absente ou multiple, "invalide" si hors du fichier. */
export function parseRange(header: string | null, size: number): { start: number; end: number } | "invalide" | null {
  const m = /^bytes=(\d*)-(\d*)$/.exec(header ?? "");
  if (!m || (!m[1] && !m[2])) return null;
  const start = m[1] ? Number(m[1]) : Math.max(0, size - Number(m[2]));
  const end = m[1] && m[2] ? Math.min(Number(m[2]), size - 1) : size - 1;
  return start > end || start >= size ? "invalide" : { start, end };
}

export async function serveFile(req: Request, file: { name: string; mimeType: string; storageKey: string; size: number | null }) {
  const params = new URL(req.url).searchParams;
  const mime = file.mimeType.toLowerCase();
  const attachment = params.get("download") === "1" || RISKY.test(mime);
  const width = THUMB_WIDTHS.includes(Number(params.get("largeur"))) && THUMBABLE.test(mime) ? Number(params.get("largeur")) : 0;
  // La clé de stockage est unique et son contenu ne change jamais.
  const etag = `"${createHash("sha1").update(`${file.storageKey}:${width}`).digest("base64url")}"`;
  const headers: Record<string, string> = {
    "Content-Type": file.mimeType,
    "Content-Disposition": `${attachment ? "attachment" : "inline"}; filename*=UTF-8''${encodeURIComponent(file.name.toWellFormed())}`,
    "Content-Security-Policy": fileCsp(mime),
    "X-Content-Type-Options": "nosniff",
    // Revalidé à chaque fois (réponse vide 304) : les droits sont donc recontrôlés.
    "Cache-Control": "private, no-cache",
    ETag: etag,
    "Accept-Ranges": "bytes",
  };
  if (req.headers.get("if-none-match") === etag) return new Response(null, { status: 304, headers });

  if (width) {
    const small = await thumbnail(file.storageKey, width);
    if (small) return new Response(new Uint8Array(small), { headers: { ...headers, "Content-Type": "image/webp", "Content-Length": String(small.length) } });
  }

  const range = file.size ? parseRange(req.headers.get("range"), file.size) : null;
  if (range === "invalide") return new Response(null, { status: 416, headers: { ...headers, "Content-Range": `bytes */${file.size}` } });
  const data = await getStorage().open(file.storageKey, range ?? undefined);
  if (!data) return new Response("File content missing", { status: 410 });
  if (range)
    return new Response(data.stream, { status: 206, headers: { ...headers, "Content-Range": `bytes ${range.start}-${range.end}/${file.size}`, "Content-Length": String(range.end - range.start + 1) } });
  return new Response(data.stream, { headers: { ...headers, ...(data.size !== null ? { "Content-Length": String(data.size) } : {}) } });
}

/** Vignettes en cours de calcul : dix personnes qui reçoivent la même photo en même temps n'en calculent qu'une. */
const inProgress = new Map<string, Promise<Buffer | null>>();

/** Deux calculs à la fois : le serveur n'a qu'un processeur et 1 Go de mémoire, et chaque original est lu en entier. */
const MAX_AT_ONCE = 2;
let running = 0;
const queue: (() => void)[] = [];
async function oneOfFew<T>(fn: () => Promise<T>) {
  if (running >= MAX_AT_ONCE) await new Promise<void>((go) => queue.push(go));
  else running++;
  try {
    return await fn();
  } finally {
    const next = queue.shift();
    if (next) next(); // la place passe au suivant
    else running--;
  }
}

/** Vignette WebP, ou null si l'image ne peut pas être réduite (l'original est alors envoyé). */
async function thumbnail(key: string, width: number): Promise<Buffer | null> {
  const place = thumbKey(key, width);
  // En cours d'abord : sur le disque local, une vignette en train d'être écrite serait lue à moitié.
  let job = inProgress.get(place);
  if (job) return job;
  const kept = await getStorage().get(place).catch(() => null);
  if (kept?.length) return kept;
  job = inProgress.get(place); // demandée par quelqu'un d'autre entre-temps
  if (!job) {
    job = oneOfFew(() => makeThumbnail(key, width)).finally(() => inProgress.delete(place));
    inProgress.set(place, job);
  }
  return job;
}

async function makeThumbnail(key: string, width: number): Promise<Buffer | null> {
  try {
    const original = await getStorage().get(key);
    if (!original) return null;
    const { default: sharp } = await import("sharp");
    const small = await sharp(original, { limitInputPixels: 60_000_000 }).rotate().resize({ width, withoutEnlargement: true }).webp({ quality: 78 }).toBuffer();
    // Un échec d'écriture n'empêche pas de l'envoyer : elle sera recalculée la fois suivante.
    await getStorage().put(thumbKey(key, width), small, "image/webp").catch((e) => console.error("[fichiers] vignette non gardée", key, e));
    return small;
  } catch (e) {
    console.error("[fichiers] vignette impossible", key, e);
    return null;
  }
}
