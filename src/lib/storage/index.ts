import path from "node:path";
import { LocalDiskStorage } from "./local";
import { SupabaseStorage } from "./supabase";
import { GcsStorage } from "./gcs";
import type { StorageProvider } from "./types";

let instance: StorageProvider | null = null;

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
  return instance;
}

export type { StorageProvider };

/** Échec de suppression dans le stockage : signalé dans les journaux (fichier orphelin à retrouver), sans bloquer l'action. */
export function logStorageError(e: unknown) {
  console.error("[stockage] suppression impossible, fichier orphelin", e);
}
