import "server-only";
import { cache } from "react";
import { db } from "@/lib/db";

/** Logo personnalisé de la barre du haut (clé de stockage, type, version pour le cache du navigateur). */
export type CustomLogo = { key: string; type: string; v: number };

export const LOGO_TYPES: Record<string, string> = { "image/png": ".png", "image/jpeg": ".jpg", "image/webp": ".webp", "image/svg+xml": ".svg" };
export const LOGO_MAX_BYTES = 512 * 1024;

export const getLogo = cache(async (): Promise<CustomLogo | null> => {
  const row = await db.appSetting.findUnique({ where: { key: "logo" } }).catch(() => null);
  if (!row) return null;
  try {
    const v = JSON.parse(row.value) as CustomLogo;
    return v && typeof v.key === "string" && typeof v.type === "string" ? v : null;
  } catch {
    return null;
  }
});
