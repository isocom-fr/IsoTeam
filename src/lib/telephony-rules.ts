/** Téléphonie (3CX) : règles pures (testables). */

export type Telephony = { enabled: boolean; template: string };
export const DEFAULT_TELEPHONY: Telephony = { enabled: false, template: "tel:{numero}" };

/** Poste saisi : chiffres, « + » en tête, espaces ignorés ; 2 à 20 caractères. Vide = pas de poste. */
export function normalizeExt(raw: unknown): { ext: string | null; error?: string } {
  const s = String(raw ?? "").replace(/[\s.\-()]/g, "");
  if (!s) return { ext: null };
  if (!/^\+?\d{2,20}$/.test(s)) return { ext: null, error: "Le poste ne doit contenir que des chiffres (2 à 20)." };
  return { ext: s };
}

/**
 * Modèle de lien d'appel : doit contenir {numero} et commencer par tel:, callto:, sip: ou https://
 * (par exemple le client web 3CX : https://votre-pbx.3cx.fr/webclient/#/call?phone={numero}).
 */
export function validateTemplate(raw: unknown): { template?: string; error?: string } {
  const t = String(raw ?? "").trim();
  if (!t.includes("{numero}")) return { error: "Le modèle doit contenir {numero}." };
  if (!/^(tel:|callto:|sip:|https:\/\/)/i.test(t)) return { error: "Le modèle doit commencer par tel:, callto:, sip: ou https://" };
  if (t.length > 300) return { error: "Modèle trop long." };
  return { template: t };
}

/** Lien d'appel d'un poste, ou null si la téléphonie est coupée ou la personne sans poste. */
export function callUrl(t: Telephony, ext: string | null | undefined) {
  if (!t.enabled || !ext) return null;
  // Poste déjà contrôlé (chiffres et « + » en tête) : inséré tel quel, « + » compris (tel:+33…).
  return t.template.replaceAll("{numero}", ext);
}

/**
 * Client web 3CX (lien https) : ouvert dans un onglet nommé, réutilisé d'un appel à l'autre (pas un nouvel
 * onglet à chaque clic). Lien tel:, callto: ou sip: : ouvert sur place par l'application de téléphonie.
 */
export function callTarget(url: string | null | undefined) {
  return url && /^https:\/\//i.test(url) ? "isoteams-3cx" : undefined;
}
