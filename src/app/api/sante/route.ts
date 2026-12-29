import { db } from "@/lib/db";

/** Contrôle de disponibilité (alerte de panne, scripts/alerte-prod.sh) : le serveur répond et la base aussi. Aucune donnée renvoyée. */
export async function GET(req: Request) {
  void req.url; // réponse calculée à chaque appel, jamais au moment du build
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([
      db.$queryRaw`SELECT 1`,
      new Promise((_, ko) => {
        timer = setTimeout(() => ko(new Error("base trop lente")), 8000);
      }),
    ]);
    return new Response("ok", { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    console.error("[sante]", e instanceof Error ? e.message : e);
    return new Response("base injoignable", { status: 503, headers: { "Cache-Control": "no-store" } });
  } finally {
    clearTimeout(timer);
  }
}
