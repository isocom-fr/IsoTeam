/** Ligne directe (information affichée sur la fiche de chacun) : règle pure, testable. */

/** Numéro saisi : chiffres, « + » en tête, espaces et séparateurs ignorés ; 2 à 20 caractères. Vide = pas de numéro. */
export function normalizeExt(raw: unknown): { ext: string | null; error?: string } {
  const s = String(raw ?? "").replace(/[\s.\-()]/g, "");
  if (!s) return { ext: null };
  if (!/^\+?\d{2,20}$/.test(s)) return { ext: null, error: "La ligne directe ne doit contenir que des chiffres (2 à 20)." };
  return { ext: s };
}
