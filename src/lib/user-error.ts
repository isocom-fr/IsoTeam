/**
 * Erreur destinée à la personne (audit du 23/12/2026).
 *
 * En production, React remplace le message de toute erreur venue du serveur par un texte anglais générique
 * (« An error occurred in the Server Components render… ») et ne transmet que son `digest`. Next garde le digest
 * fourni par l'erreur : on y range donc le message, encodé, pour le retrouver dans le navigateur avec errorText().
 * Les erreurs imprévues (base de données, réseau) gardent leur digest opaque et ne divulguent rien.
 */
const PREFIX = "ISO-MSG:";

export class UserError extends Error {
  digest: string;
  constructor(message: string) {
    super(message);
    this.name = "UserError";
    this.digest = PREFIX + encodeURIComponent(message);
  }
}

/** Onglet ouvert avant une mise en ligne : ses actions n'existent plus sur le serveur. Le message bref propose de recharger. */
export const OUTDATED = "IsoTeams a été mis à jour. Rechargez la page pour continuer.";

/** Message à afficher pour une erreur attrapée dans le navigateur (ou le texte de repli). */
export function errorText(e: unknown, fallback = "Une erreur est survenue. Réessayez."): string {
  if (e && typeof e === "object") {
    const digest = (e as { digest?: unknown }).digest;
    if (typeof digest === "string" && digest.startsWith(PREFIX)) {
      try {
        return decodeURIComponent(digest.slice(PREFIX.length));
      } catch {
        return fallback;
      }
    }
    const text = e instanceof Error ? `${e.name} ${e.message}` : "";
    if (/UnrecognizedActionError|Failed to find Server Action|was not found on the server|unexpected response was received/i.test(text)) return OUTDATED;
    // Erreur du serveur sans message transmissible (digest opaque) : texte de repli.
    if (typeof digest === "string") return fallback;
    // Erreur levée dans le navigateur par notre propre code : son message est déjà en français.
    if (e instanceof Error && e.message && e.name !== "TypeError" && !/omitted in production|Failed to fetch|NetworkError|Load failed/i.test(e.message)) return e.message;
  }
  return fallback;
}

/** Erreurs internes de Next (redirection, page introuvable) : à relancer telles quelles. */
export function isNextInternal(e: unknown) {
  const d = e && typeof e === "object" ? (e as { digest?: unknown }).digest : null;
  return typeof d === "string" && (d.startsWith("NEXT_REDIRECT") || d.startsWith("NEXT_HTTP_ERROR_FALLBACK") || d === "NEXT_NOT_FOUND");
}
