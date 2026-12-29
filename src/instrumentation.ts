// Appelé une fois au démarrage du serveur Next.js, avant la première requête.
export async function register() {
  const instance = process.env.CLOUD_SQL_INSTANCE;
  if (process.env.NEXT_RUNTIME !== "nodejs" || !instance) return;

  const { startCloudSqlProxy } = await import("./lib/cloud-sql");
  // Une seule panne de quelques secondes au démarrage laissait le serveur en erreur pour toujours (audit du 28/12/2026) :
  // on réessaie, de plus en plus lentement, jusqu'à ce que la base réponde.
  for (let attempt = 1; ; attempt++) {
    try {
      await startCloudSqlProxy(instance);
      return;
    } catch (e) {
      console.error(`[cloud-sql] ouverture impossible (essai ${attempt})`, e instanceof Error ? e.message : e);
      await new Promise((ok) => setTimeout(ok, Math.min(15_000, 500 * 2 ** Math.min(attempt, 5))));
    }
  }
}
