import "server-only";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";

/**
 * Exécute fn dans une transaction, une seule à la fois pour une même clé (verrou Postgres, valable entre les deux
 * instances du serveur) : votes et réactions simultanés, dernier administrateur, renouvellement d'un jeton…
 */
export async function withLock<T>(key: string, fn: (tx: Prisma.TransactionClient) => Promise<T>): Promise<T> {
  return db.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${key}, 0))`;
    return fn(tx);
  });
}
