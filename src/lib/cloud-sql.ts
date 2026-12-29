import { mkdir, rm } from "node:fs/promises";
import { Connector, IpAddressTypes } from "@google-cloud/cloud-sql-connector";

/**
 * Connexion à Cloud SQL depuis Firebase App Hosting (Cloud Run).
 *
 * Le connecteur Cloud SQL ouvre une socket Unix locale qui relaie, chiffré et
 * authentifié par le compte de service du backend (rôle Cloud SQL Client),
 * vers l'instance. Prisma s'y connecte comme à un Postgres local :
 *
 *   DATABASE_URL=postgresql://UTILISATEUR:MOT_DE_PASSE@localhost/BASE?host=/tmp/cloudsql
 *
 * Aucun réseau autorisé ni IP fixe n'est nécessaire. Activé seulement si
 * CLOUD_SQL_INSTANCE est défini (en local, on garde un Postgres classique).
 */
export const CLOUD_SQL_SOCKET_DIR = "/tmp/cloudsql";

const globalForCloudSql = globalThis as unknown as { cloudSqlConnector?: Connector };

export async function startCloudSqlProxy(instanceConnectionName: string) {
  if (globalForCloudSql.cloudSqlConnector) return;

  const socketPath = `${CLOUD_SQL_SOCKET_DIR}/.s.PGSQL.5432`; // nom imposé par Postgres
  await mkdir(CLOUD_SQL_SOCKET_DIR, { recursive: true });
  await rm(socketPath, { force: true }); // socket orpheline d'un démarrage précédent

  const connector = new Connector();
  try {
    await connector.startLocalProxy({
      instanceConnectionName,
      ipType: IpAddressTypes.PUBLIC,
      listenOptions: { path: socketPath },
    });
  } catch (e) {
    connector.close(); // essai suivant avec un connecteur neuf (voir instrumentation.ts)
    throw e;
  }
  globalForCloudSql.cloudSqlConnector = connector;
  console.log(`[cloud-sql] proxy local prêt vers ${instanceConnectionName}`);
}
