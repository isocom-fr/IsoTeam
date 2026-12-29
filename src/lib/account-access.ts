import "server-only";
import { db } from "@/lib/db";
import { revokeAllMcp } from "@/lib/mcp/core";

/**
 * Coupe tout ce qui survit à la fermeture des sessions (audit du 28/12/2026) : notifications système des appareils et
 * agents IA. À appeler chaque fois que sessionVersion augmente (téléphone perdu, mot de passe changé, désactivation).
 * Un appareil légitime se réabonne tout seul à la prochaine ouverture d'IsoTeams.
 */
export async function closeOtherAccess(userId: string) {
  await db.pushSubscription.deleteMany({ where: { userId } });
  await revokeAllMcp(userId);
}
