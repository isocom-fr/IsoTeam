import "server-only";
import { PrismaClient } from "@prisma/client";

/**
 * Nombre maximal de connexions à la base par instance du serveur.
 * La petite instance Cloud SQL n'accepte que quelques dizaines de connexions au total ; sans limite,
 * Prisma en ouvre une dizaine par client et la base sature dès que deux versions tournent en même temps
 * (pendant un déploiement). Réglable par DB_POOL_SIZE, ou directement dans DATABASE_URL (connection_limit).
 */
const POOL_SIZE = process.env.DB_POOL_SIZE ?? "4";

function databaseUrl() {
  const url = process.env.DATABASE_URL;
  if (!url || /[?&]connection_limit=/.test(url)) return url;
  const sep = url.includes("?") ? "&" : "?";
  return `${url}${sep}connection_limit=${POOL_SIZE}&pool_timeout=20`;
}

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

// Un seul client par processus, y compris en production : chaque client a son propre lot de connexions,
// et le serveur peut charger ce module plusieurs fois (pages, routes d'API, actions).
export const db = (globalForPrisma.prisma ??= new PrismaClient({ datasources: { db: { url: databaseUrl() } } }));
