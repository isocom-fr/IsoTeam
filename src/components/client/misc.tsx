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

const IDLE_AFTER_MS = 2 * 60_000; // sans clic, frappe, défilement ni toucher depuis 2 minutes
const IDLE_EVERY_MS = 60_000; // rythme ralenti pendant l'inactivité

/**
 * Relit les données du serveur à intervalle régulier tant que l'onglet est visible (en attendant le temps réel).
 * Ralentit à une fois par minute quand la personne n'interagit plus, et rattrape dès qu'elle revient.
 */
export function AutoRefresh({ ms = 10000 }: { ms?: number }) {
  const router = useRouter();
  useEffect(() => {
    let lastInput = Date.now();
    let lastRefresh = Date.now();
    const refresh = () => {
      lastRefresh = Date.now();
      router.refresh();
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
  }, [ms, router]);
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
