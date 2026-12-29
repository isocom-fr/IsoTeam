/**
 * Poids total d'un envoi (audit du 28/12/2026) : Cloud Run refuse toute requête de plus de 32 Mo. IsoTeams annonçait
 * 100 Mo, et l'envoi échouait après avoir tout téléversé. Contrôlé avant l'envoi dans le navigateur, puis par le serveur.
 */
export const MAX_BATCH_MB = 30;

export function batchTooHeavy(files: { size: number }[]): string | null {
  const total = files.reduce((n, f) => n + f.size, 0);
  if (total <= MAX_BATCH_MB * 1024 * 1024) return null;
  return `Envoi trop lourd : ${Math.ceil(total / 1048576)} Mo pour ${MAX_BATCH_MB} Mo au plus en une fois. ${files.length > 1 ? "Envoyez les fichiers en plusieurs fois, ou d" : "D"}éposez le plus lourd ailleurs et partagez son lien.`;
}
