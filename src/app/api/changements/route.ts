import { NextResponse } from "next/server";
import { apiUser } from "@/lib/session";
import { currentStamps } from "@/lib/changes";
import { liveVersion, nextChange } from "@/lib/live-ticker";

/**
 * Attente la plus longue d'une demande (LIVE_WAIT_MS, 25000 conseillé) ; le navigateur en relance une aussitôt. 0 par défaut :
 * réponse immédiate et nouvelle question toutes les 2 s, comme avant. Une demande gardée ouverte fait arriver les messages
 * plus vite, mais Cloud Run facture le processeur tant qu'elle dure : à n'activer que sur un serveur à prix fixe.
 */
const MAX_WAIT_MS = Math.min(50_000, Math.max(0, Number(process.env.LIVE_WAIT_MS) || 0));
/** Sans demande gardée ouverte : délai avant la question suivante. */
const POLL_MS = 2000;
/** Ce qui n'avance pas de version (frappe, rappels, tâches, autre appareil) est relu à ce rythme, comme avant. */
const RECHECK_MS = 2000;

/**
 * GET ?portee=c:<id>|ch:<id>|fil:<id>&c=<empreinte>&s=<empreinte de la portée>&attente=<ms> : répond dès que l'une des deux
 * ne correspond plus à ce que la page affiche, ou que les personnes en train d'écrire (e) changent, sinon à la fin de
 * l'attente. Sans attente : réponse immédiate.
 */
export async function GET(req: Request) {
  const user = await apiUser();
  if (!user) return NextResponse.json({ error: "Connectez-vous d’abord." }, { status: 401 });
  const q = new URL(req.url).searchParams;
  const scope = q.get("portee");
  const safe = scope && /^(c|ch|fil):[a-z0-9]{6,40}$/.test(scope) ? scope : null;
  const end = Date.now() + Math.min(MAX_WAIT_MS, Math.max(0, Number(q.get("attente")) || 0));
  for (;;) {
    const version = liveVersion();
    const now = await currentStamps(user.id, safe);
    const left = end - Date.now();
    if (now.c !== q.get("c") || now.s !== (q.get("s") ?? "") || now.ecrit.join(",") !== (q.get("e") ?? "") || left <= 0 || req.signal.aborted)
      // `v` : onglets ouverts avant cette version.
      return NextResponse.json({ ...now, v: now.c + now.s, pause: MAX_WAIT_MS ? 0 : POLL_MS }, { headers: { "Cache-Control": "no-store" } });
    await nextChange(version, Math.min(RECHECK_MS, left), req.signal);
  }
}
