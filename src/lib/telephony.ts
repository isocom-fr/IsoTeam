import "server-only";
import { cache } from "react";
import { db } from "@/lib/db";
import { DEFAULT_TELEPHONY, type Telephony } from "@/lib/telephony-rules";

/** Réglage de la téléphonie (Administration › Téléphonie) ; désactivée tant qu'un administrateur ne l'a pas activée. */
export const getTelephony = cache(async (): Promise<Telephony> => {
  const row = await db.appSetting.findUnique({ where: { key: "telephony" } }).catch(() => null);
  if (!row) return DEFAULT_TELEPHONY;
  try {
    const v = JSON.parse(row.value) as Partial<Telephony>;
    return { enabled: v.enabled === true, template: typeof v.template === "string" && v.template ? v.template : DEFAULT_TELEPHONY.template };
  } catch {
    return DEFAULT_TELEPHONY;
  }
});
