"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { chatDate, listDate } from "@/lib/utils";
import { heartbeat } from "@/lib/actions";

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
export function AutoRefresh({ ms = 10000, scope }: { ms?: number; /** Portée suivie par le rechargement intelligent (lot C6) : c:, ch: ou fil: suivi de l'identifiant. */ scope?: string }) {
  const router = useRouter();
  // Avec une portée : c'est LiveRefresh (barre d'application) qui surveille les changements, plus de rechargement à l'aveugle.
  useEffect(() => {
    if (!scope) return;
    liveScope = scope;
    window.dispatchEvent(new Event(LIVE_EVENT));
    return () => {
      if (liveScope === scope) liveScope = null;
    };
  }, [scope]);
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

let liveScope: string | null = null;
const LIVE_EVENT = "isoteams:live-scope";
const LIVE_ACTIVE_MS = 2000; // personne active : toutes les 2 s
const LIVE_IDLE_MS = 20_000; // inactive depuis 2 min : toutes les 20 s

/**
 * Une seule surveillance pour toute l'application : demande une empreinte légère (/api/changements) et ne recalcule
 * la page que si elle a changé. Arrêtée quand l'onglet est caché, relancée tout de suite au retour.
 */
export function LiveRefresh() {
  const router = useRouter();
  useEffect(() => {
    let last: string | null = null;
    let lastScope: string | null = liveScope;
    let lastInput = Date.now();
    let busy = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let stopped = false; // page quittée pendant une demande : la surveillance ne repart pas
    const check = async () => {
      if (stopped || busy || document.visibilityState !== "visible") return;
      busy = true;
      try {
        const scope = liveScope;
        const r = await fetch(`/api/changements${scope ? `?portee=${encodeURIComponent(scope)}` : ""}`, { cache: "no-store" });
        if (r.ok) {
          const { v } = (await r.json()) as { v: string };
          if (stopped) return;
          // Changement de page : nouvelle référence, sans recharger (la page vient d'être rendue).
          if (scope !== lastScope) {
            lastScope = scope;
            last = v;
          } else if (last !== null && v !== last) {
            // Carte en cours de déplacement : le changement sera relu au tour suivant.
            if (document.body.dataset.dragging) return;
            last = v;
            router.refresh();
          } else last = v;
        }
      } catch {
        /* hors ligne : on réessaie au tour suivant */
      } finally {
        busy = false;
      }
    };
    const loop = () => {
      const idle = Date.now() - lastInput > IDLE_AFTER_MS;
      timer = setTimeout(async () => {
        await check();
        if (!stopped) loop();
      }, idle ? LIVE_IDLE_MS : LIVE_ACTIVE_MS);
    };
    const onInput = () => {
      const wasIdle = Date.now() - lastInput > IDLE_AFTER_MS;
      lastInput = Date.now();
      if (wasIdle) void check();
    };
    const onVisible = () => {
      if (document.visibilityState === "visible") void check();
    };
    const onScope = () => void check();
    const events = ["pointerdown", "keydown", "scroll", "touchstart"] as const;
    for (const e of events) window.addEventListener(e, onInput, { passive: true, capture: true });
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener(LIVE_EVENT, onScope);
    void check();
    loop();
    return () => {
      stopped = true;
      if (timer) clearTimeout(timer);
      for (const e of events) window.removeEventListener(e, onInput, { capture: true });
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener(LIVE_EVENT, onScope);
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

/** Recharge une fois après un délai (ex. faire disparaître « … est en train d'écrire » qui expire sans changement en base). */
export function RefreshAfter({ ms, stamp }: { ms: number; stamp: string }) {
  const router = useRouter();
  useEffect(() => {
    const t = setTimeout(() => void refreshIfOnline(router), ms);
    return () => clearTimeout(t);
  }, [ms, stamp, router]);
  return null;
}
