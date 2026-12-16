/**
 * Remplit l'index des liens partagés (onglet Fichiers › Liens des canaux) pour les messages existants.
 * Relançable sans risque : l'index de chaque message est remplacé. Ne modifie aucun message.
 * Lancer en production comme une migration (tunnel Cloud SQL, voir DEPLOIEMENT-FIREBASE.md) :
 *   npx tsx scripts/index-links.ts
 */
import { PrismaClient } from "@prisma/client";
import { extractLinks } from "../src/lib/links";

const db = new PrismaClient();

async function main() {
  let cursor: string | undefined;
  let messages = 0;
  let links = 0;
  for (;;) {
    const batch = await db.message.findMany({
      where: { deletedAt: null },
      orderBy: { id: "asc" },
      take: 500,
      ...(cursor ? { skip: 1, cursor: { id: cursor } } : {}),
      select: { id: true, channelId: true, html: true, body: true, createdAt: true },
    });
    if (batch.length === 0) break;
    for (const m of batch) {
      const found = extractLinks(m.html, m.body);
      await db.$transaction([
        db.messageLink.deleteMany({ where: { messageId: m.id } }),
        ...(found.length ? [db.messageLink.createMany({ data: found.map((l) => ({ messageId: m.id, channelId: m.channelId, url: l.url, title: l.title, createdAt: m.createdAt })) })] : []),
      ]);
      links += found.length;
    }
    messages += batch.length;
    cursor = batch.at(-1)!.id;
  }
  console.log(`${messages} messages parcourus, ${links} liens indexés.`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => db.$disconnect());
