"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { chatDate, listDate } from "@/lib/utils";
import { heartbeat, readAndRefresh } from "@/lib/actions";
import { keptUnread } from "@/components/client/kept-unread";
import { showTyping, typingNow } from "@/components/client/typing-line";

/**
 * Signale au serveur que la personne utilise IsoTeams (onglet visible + clavier, souris ou toucher
 * dans les 2 dernières minutes), au plus une fois par minute. Sert à la présence et à ne pas envoyer d'e-mail inutile.
 * Onglet ouvert mais inactif : signal « inactif » toutes les 5 minutes (présence Absent).
 */
export function Presence() {
  useEffect(() => {
    let lastInput = Date.now();
    let lastBeat = 0;
    let lastIdleBeat = 0;
    const beat = () => {
      const now = Date.now();
      if (document.visibilityState === "visible" && now - lastInput <= 2 * 60_000) {
        if (now - lastBeat < 60_000) return;
        lastBeat = now;
        heartbeat().catch(() => {});
        return;
      }
      // IsoTeams ouvert sans activité (ou en arrière-plan) : « Absent » plutôt que « Hors ligne », toutes les 5 min.
      if (now - lastIdleBeat < 5 * 60_000) return;
      lastIdleBeat = now;
      heartbeat(true).catch(() => {});
    };
    const onInput = () => {
      lastInput = Date.now();
      beat();
    };
    const events = ["pointerdown", "keydown", "scroll", "touchstart"] as const;
    events.forEach((e) => window.addEventListener(e, onInput, { passive: true, capture: true }));
    document.addEventListener("visibilitychange", onInput);
    const t = setInterval(beat, 30_000);
    beat();
    return () => {
      events.forEach((e) => window.removeEventListener(e, onInput, { capture: true }));
      document.removeEventListener("visibilitychange", onInput);
      clearInterval(t);
    };
  }, []);
  return null;
}

/**
 * Relit la page seulement si le serveur répond (audit du 28/12/2026) : sans réseau, Next recharge toute la page à la place,
 * et le tableau de tâches était remplacé par « Pas de connexion Internet », saisie comprise.
 */
export async function refreshIfOnline(router: { refresh: () => void }) {
  if (!navigator.onLine) return;
  try {
    const r = await fetch("/api/changements", { cache: "no-store" });
    if (r.ok) router.refresh();
  } catch {
    /* serveur injoignable : on garde la page affichée */
  }
}

const IDLE_AFTER_MS = 2 * 60_000; // sans clic, frappe, défilement ni toucher depuis 2 minutes
const IDLE_EVERY_MS = 60_000; // rythme ralenti pendant l'inactivité

/**
 * Relit les données du serveur à intervalle régulier tant que l'onglet est visible (en attendant le temps réel).
 * Ralentit à une fois par minute quand la personne n'interagit plus, et rattrape dès qu'elle revient.
 */
export function AutoRefresh({ ms = 10000, scope, stamp = "", atEnd = false }: { ms?: number; /** Portée suivie par le rechargement intelligent (lot C6) : c:, ch: ou fil: suivi de l'identifiant. */ scope?: string; /** Empreinte de la portée, lue avant les données affichées */ stamp?: string; /** Les derniers messages de la conversation sont affichés */ atEnd?: boolean }) {
  const router = useRouter();
  // Avec une portée : c'est LiveRefresh (barre d'application) qui surveille les changements, plus de rechargement à l'aveugle.
  useEffect(() => {
    if (!scope) return;
    Object.assign(live, { scope, s: stamp, atEnd });
    window.dispatchEvent(new Event(LIVE_EVENT));
    return () => {
      if (live.scope !== scope) return;
      Object.assign(live, { scope: null, s: "", atEnd: false });
      showTyping([]);
    };
  }, [scope, stamp, atEnd]);
  useEffect(() => {
    if (scope) return;
    let lastInput = Date.now();
    let lastRefresh = Date.now();
    const refresh = () => {
      // Glisser-déposer en cours (tableau de tâches) : pas de rechargement, la carte ne « saute » pas (audit du 23/12/2026).
      if (document.body.dataset.dragging) return;
      lastRefresh = Date.now();
      void refreshIfOnline(router);
    };
    const onInput = () => {
      const wasIdle = Date.now() - lastInput > IDLE_AFTER_MS;
      lastInput = Date.now();
      if (wasIdle && Date.now() - lastRefresh > ms && document.visibilityState === "visible") refresh();
    };
    const events = ["pointerdown", "keydown", "scroll", "touchstart"] as const;
    for (const e of events) window.addEventListener(e, onInput, { passive: true, capture: true });
    const t = setInterval(() => {
      if (document.visibilityState !== "visible") return;
      const idle = Date.now() - lastInput > IDLE_AFTER_MS;
      if (!idle || Date.now() - lastRefresh >= IDLE_EVERY_MS) refresh();
    }, ms);
    return () => {
      clearInterval(t);
      for (const e of events) window.removeEventListener(e, onInput, { capture: true });
    };
  }, [ms, router, scope]);
  return null;
}

/* ---------- Rechargement intelligent (lot C6, option A) ---------- */

/** Ce que la page affichée connaît déjà : sa portée, et les empreintes rendues avec elle (commune et de la portée). */
const live: { scope: string | null; c: string | null; s: string; atEnd: boolean } = { scope: null, c: null, s: "", atEnd: false };
const LIVE_EVENT = "isoteams:live-scope";
const LIVE_WAIT_MS = 25_000; // le serveur peut garder la demande jusqu'au prochain changement, ou jusque-là (voir /api/changements)
const LIVE_IDLE_MS = 20_000; // inactive depuis 2 min : pas plus d'un recalcul toutes les 20 s

/**
 * Une seule surveillance pour toute l'application : le serveur répond dès que la page affichée n'est plus à jour
 * (/api/changements), et elle n'est recalculée qu'à ce moment. Arrêtée quand l'onglet est caché, relancée au retour.
 */
export function LiveRefresh({ stamp }: { stamp: string }) {
  const router = useRouter();
  useEffect(() => {
    live.c = stamp;
    window.dispatchEvent(new Event(LIVE_EVENT));
  }, [stamp]);
  useEffect(() => {
    let stopped = false;
    let lastInput = Date.now();
    let request: AbortController | null = null;
    let wake = () => {};
    const sleep = (ms: number) =>
      new Promise<void>((ok) => {
        const t = setTimeout(ok, ms);
        wake = () => {
          clearTimeout(t);
          ok();
        };
      });
    const loop = async () => {
      while (!stopped) {
        const { scope, c, s, atEnd } = live;
        if (c === null || document.visibilityState !== "visible") {
          await sleep(60_000); // réveillée par le retour sur l'onglet ou la fin du rendu
          continue;
        }
        request = new AbortController();
        try {
          const q = new URLSearchParams({ c, s, e: typingNow().join(","), attente: String(LIVE_WAIT_MS), ...(scope ? { portee: scope } : {}) });
          const r = await fetch(`/api/changements?${q}`, { cache: "no-store", signal: request.signal });
          if (!r.ok) {
            await sleep(5000);
            continue;
          }
          const now = (await r.json()) as { c: string; s: string; ecrit?: string[]; pause?: number };
          if (!stopped && live.scope === scope) showTyping(now.ecrit ?? []);
          // Rien de neuf et demande non gardée par le serveur : prochaine question dans 2 s (20 s si la personne est inactive).
          if (now.pause && now.c === c && now.s === s) await sleep(Date.now() - lastInput > IDLE_AFTER_MS ? LIVE_IDLE_MS : now.pause);
          if (stopped || (now.c === c && now.s === s) || live.scope !== scope || live.c !== c || live.s !== s) continue;
          // Carte en cours de déplacement : le changement sera relu ensuite.
          if (document.body.dataset.dragging) {
            await sleep(2000);
            continue;
          }
          // Conversation ouverte sur ses derniers messages : lue et relue en une seule demande.
          const conversation = scope?.startsWith("c:") && atEnd ? scope.slice(2) : null;
          if (conversation && !keptUnread.has(conversation)) await readAndRefresh(conversation).catch(() => refreshIfOnline(router));
          else router.refresh();
          // Le nouveau rendu apporte ses empreintes ; sinon, celles du serveur évitent de tourner en boucle.
          if (live.c === c && live.s === s) await sleep(10_000);
          if (live.scope === scope && live.c === c && live.s === s) Object.assign(live, { c: now.c, s: now.s });
          if (Date.now() - lastInput > IDLE_AFTER_MS) await sleep(LIVE_IDLE_MS);
        } catch {
          if (request.signal.aborted) continue;
          showTyping([]);
          await sleep(3000); // hors ligne : on réessaie
        }
      }
    };
    const onInput = () => {
      const wasIdle = Date.now() - lastInput > IDLE_AFTER_MS;
      lastInput = Date.now();
      if (wasIdle) wake();
    };
    const restart = () => {
      request?.abort();
      wake();
    };
    const events = ["pointerdown", "keydown", "scroll", "touchstart"] as const;
    for (const e of events) window.addEventListener(e, onInput, { passive: true, capture: true });
    document.addEventListener("visibilitychange", restart);
    window.addEventListener(LIVE_EVENT, restart);
    void loop();
    return () => {
      stopped = true;
      restart();
      for (const e of events) window.removeEventListener(e, onInput, { capture: true });
      document.removeEventListener("visibilitychange", restart);
      window.removeEventListener(LIVE_EVENT, restart);
    };
  }, [router]);
  return null;
}

/** Keeps a scroll container pinned to the bottom when content first renders and when it grows. */
/** Fait défiler jusqu'en bas à chaque nouveau message, ou une fois jusqu'au message `focusId` (ouvert depuis une notification). */
export function ScrollToBottom({ dep, focusId }: { dep: string; focusId?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const focused = useRef<string | null>(null);
  useEffect(() => {
    const el = ref.current?.closest("[data-scroll]") as HTMLElement | null;
    if (!el) return;
    if (focusId && focused.current !== focusId) {
      const target = document.getElementById(`msg-${focusId}`);
      if (target) {
        focused.current = focusId;
        target.scrollIntoView({ block: "center" });
        return;
      }
    }
    el.scrollTop = el.scrollHeight; // nouveau message reçu après l'ouverture : retour en bas
  }, [dep, focusId]);
  return <div ref={ref} />;
}

/** Affiche une date en heure de Paris, identique sur le serveur et dans le navigateur. */
export function LocalTime({ iso, mode = "chat" }: { iso: string; mode?: "chat" | "list" | "time" | "datetime" }) {
  const d = new Date(iso);
  const text =
    mode === "chat"
      ? chatDate(d)
      : mode === "list"
        ? listDate(d)
        : mode === "time"
          ? d.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Paris" })
          : d.toLocaleString("fr-FR", { dateStyle: "medium", timeStyle: "short", timeZone: "Europe/Paris" });
  return (
    <time dateTime={iso} title={d.toLocaleString("fr-FR", { dateStyle: "full", timeStyle: "short", timeZone: "Europe/Paris" })} suppressHydrationWarning>
      {text}
    </time>
  );
}

/**
 * Bouton « Copier » sur chaque bloc de code affiché dans un message (pas dans l'éditeur).
 * Pas de coloration syntaxique : une bibliothèque légère dépasserait 30 Ko chargés à la demande.
 */
export function CodeCopy() {
  useEffect(() => {
    const add = () => {
      document.querySelectorAll<HTMLPreElement>(".rich pre").forEach((pre) => {
        if (pre.closest("[contenteditable=true]") || pre.querySelector(".code-copy")) return;
        const b = document.createElement("button");
        b.type = "button";
        b.className = "code-copy";
        b.textContent = "Copier";
        b.setAttribute("aria-label", "Copier le code");
        b.addEventListener("click", () => {
          const code = pre.querySelector("code")?.innerText ?? [...pre.childNodes].filter((n) => n !== b).map((n) => n.textContent).join("");
          void navigator.clipboard?.writeText(code).then(() => {
            b.textContent = "Copié";
            setTimeout(() => (b.textContent = "Copier"), 1500);
          });
        });
        pre.appendChild(b);
      });
    };
    add();
    let t: ReturnType<typeof setTimeout> | null = null;
    const mo = new MutationObserver(() => {
      if (t) return;
      t = setTimeout(() => {
        t = null;
        add();
      }, 200);
    });
    mo.observe(document.body, { childList: true, subtree: true });
    return () => {
      mo.disconnect();
      if (t) clearTimeout(t);
    };
  }, []);
  return null;
}

/**
 * Texte long replié (lot D4) : au-delà de `lines` lignes, la publication est coupée avec « voir plus »
 * (puis « voir moins »). Mesuré dans le navigateur, sans changer le rendu du serveur.
 */
export function FoldLong({ lines = 8, children }: { lines?: number; children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [long, setLong] = useState(false);
  const [open, setOpen] = useState(false);
  const max = `${lines * 1.5}em`;
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const check = () => {
      const lh = parseFloat(getComputedStyle(el).lineHeight) || 21;
      setLong(el.scrollHeight > lh * lines + 4);
    };
    check();
    const ro = new ResizeObserver(check);
    ro.observe(el);
    return () => ro.disconnect();
  }, [lines]);
  return (
    <div>
      <div ref={ref} className="overflow-hidden" style={long && !open ? { maxHeight: max, maskImage: "linear-gradient(to bottom, #000 70%, transparent)" } : undefined}>
        {children}
      </div>
      {long && (
        <button type="button" onClick={() => setOpen(!open)} className="mt-1 text-[13px] font-semibold text-navy hover:underline">
          {open ? "voir moins" : "voir plus"}
        </button>
      )}
    </div>
  );
}
