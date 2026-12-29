/**
 * Conversations que la personne vient de marquer « non lu » alors qu'elles sont ouvertes : le retour sur l'onglet ne les
 * remarque pas « lu » (audit du 28/12/2026). Oublié dès qu'un nouveau message s'affiche ou que la conversation est rouverte.
 */
export const keptUnread = new Set<string>();
