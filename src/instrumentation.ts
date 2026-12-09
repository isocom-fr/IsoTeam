// Appelé une fois au démarrage du serveur Next.js, avant la première requête.
export async function register() {
  const instance = process.env.CLOUD_SQL_INSTANCE;
  if (process.env.NEXT_RUNTIME !== "nodejs" || !instance) return;

  const { startCloudSqlProxy } = await import("./lib/cloud-sql");
  await startCloudSqlProxy(instance);
}
