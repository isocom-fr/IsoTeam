import "server-only";
import { db } from "@/lib/db";

/**
 * Réveil des onglets en attente (/api/changements) : une seule lecture légère toutes les 150 ms par serveur, quel que soit
 * le nombre d'onglets, et aucune quand personne n'attend. Les versions des conversations et des canaux ne bougent qu'à la
 * validation en base : un message d'un autre serveur est vu de la même façon.
 */
const TICK_MS = 150;
type Ticker = { version: string | null; wake: Set<() => void>; timer: ReturnType<typeof setTimeout> | null };
const g = globalThis as unknown as { __liveTicker?: Ticker };
const t: Ticker = (g.__liveTicker ??= { version: null, wake: new Set(), timer: null });

async function tick() {
  try {
    const [r] = await db.$queryRaw<{ v: string }[]>`SELECT concat((SELECT sum("changeSeq") FROM "Conversation"), '-', (SELECT sum("changeSeq") FROM "Channel")) AS v`;
    if (r.v !== t.version) {
      t.version = r.v;
      for (const w of [...t.wake]) w();
    }
  } catch {
    /* base injoignable : les attentes se terminent d'elles-mêmes */
  }
  t.timer = t.wake.size ? setTimeout(tick, TICK_MS) : null;
}

/** Version connue avant de lire l'empreinte : à redonner à nextChange, pour ne pas manquer un changement entre les deux. */
export const liveVersion = () => t.version;

/** Se termine au prochain changement d'une conversation ou d'un canal, ou après `ms`. */
export function nextChange(since: string | null, ms: number, signal: AbortSignal) {
  return new Promise<void>((ok) => {
    if (signal.aborted || t.version !== since) return ok();
    const end = () => {
      clearTimeout(timer);
      t.wake.delete(end);
      signal.removeEventListener("abort", end);
      ok();
    };
    const timer = setTimeout(end, ms);
    t.wake.add(end);
    signal.addEventListener("abort", end, { once: true });
    t.timer ??= setTimeout(tick, TICK_MS);
  });
}
