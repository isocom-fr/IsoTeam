import "server-only";
import { randomUUID } from "node:crypto";
import { getStorage } from "@/lib/storage";

type Stored = { name: string; mimeType: string; size: number; storageKey: string };

/**
 * Recopie des pièces jointes vers une autre conversation ou un autre canal (transfert, publication dans plusieurs canaux) :
 * chaque copie a ses propres droits et survit à la suppression de l'original. Un fichier absent du stockage est ignoré.
 */
export async function copyFiles(files: Stored[], folder: string): Promise<Stored[]> {
  const storage = getStorage();
  const out: Stored[] = [];
  for (const f of files) {
    const data = await storage.get(f.storageKey);
    if (!data) continue;
    const ext = /\.[a-z0-9-]{1,20}$/i.exec(f.storageKey)?.[0] ?? "";
    const storageKey = `${folder}/${randomUUID()}${ext}`;
    await storage.put(storageKey, data, f.mimeType);
    out.push({ name: f.name, mimeType: f.mimeType, size: f.size, storageKey });
  }
  return out;
}
