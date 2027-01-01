import path from "node:path";
import { LocalDiskStorage } from "./local";
import { SupabaseStorage } from "./supabase";
import { GcsStorage } from "./gcs";
import type { StorageProvider } from "./types";

let instance: StorageProvider | null = null;

/** Largeurs de vignettes servies (?largeur=, voir lib/file-response). */
export const THUMB_WIDTHS = [480, 960];
/** Emplacement de la vignette d'une image : à part des originaux, sous une clé déduite de la leur. */
export const thumbKey = (key: string, width: number) => `vignettes/${width}/${key}`;

/** Supprimer un fichier emporte ses vignettes : sinon une photo retirée resterait dans le stockage en petit. */
function withThumbnails(storage: StorageProvider) {
  const remove = storage.delete.bind(storage);
  storage.delete = async (key) => void (await Promise.all([remove(key), ...THUMB_WIDTHS.map((w) => remove(thumbKey(key, w)))]));
  return storage;
}

export function getStorage(): StorageProvider {
  if (instance) return instance;
  const driver = process.env.STORAGE_DRIVER ?? "local";
  if (driver === "gcs") {
    if (!process.env.GCS_BUCKET) throw new Error("STORAGE_DRIVER=gcs needs GCS_BUCKET (ex. mon-projet.firebasestorage.app)");
    instance = new GcsStorage(process.env.GCS_BUCKET);
  } else if (driver === "supabase") {
    const { SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, SUPABASE_BUCKET } = process.env;
    if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
      throw new Error("STORAGE_DRIVER=supabase needs SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY");
    }
    instance = new SupabaseStorage(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, SUPABASE_BUCKET ?? "isoteams-files");
  } else {
    const dir = process.env.LOCAL_STORAGE_DIR ?? path.join(process.cwd(), ".data", "uploads");
    instance = new LocalDiskStorage(dir);
  }
  return withThumbnails(instance);
}

export type { StorageProvider };

/** Échec de suppression dans le stockage : signalé dans les journaux (fichier orphelin à retrouver), sans bloquer l'action. */
export function logStorageError(e: unknown) {
  console.error("[stockage] suppression impossible, fichier orphelin", e);
}
