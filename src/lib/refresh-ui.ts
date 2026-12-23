import "server-only";
import { refresh, revalidatePath } from "next/cache";

/**
 * Après une action de la personne (réaction, lu, épingle, suivi…) : recalcule seulement la page affichée,
 * barre latérale comprise, au lieu d'invalider toute l'application (audit du 23/12/2026). Les autres pages sont
 * rendues à la demande et relues à la navigation. Hors action serveur (route d'API, tâche planifiée), on garde
 * l'invalidation complète.
 */
export function refreshUi() {
  try {
    refresh();
  } catch {
    revalidatePath("/", "layout");
  }
}
