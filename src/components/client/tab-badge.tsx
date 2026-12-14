"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";

const PREFIX = /^\(\d+\+?\)\s/;
const label = (n: number) => (n > 99 ? "99+" : String(n));

/** Icône de l'onglet avec une pastille corail chiffrée en haut à droite (données PNG). */
async function drawFavicon(src: string, n: number): Promise<string | null> {
  const img = new Image();
  img.src = src;
  try {
    await img.decode();
  } catch {
    return null;
  }
  const size = 64;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  ctx.drawImage(img, 0, 0, size, size);
  const text = label(n);
  const r = text.length > 2 ? 20 : 18;
  const cx = size - r + (text.length > 2 ? 2 : 0);
  const cy = r;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fillStyle = "#e5484d";
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = "#ffffff";
  ctx.stroke();
  ctx.fillStyle = "#ffffff";
  ctx.font = `bold ${text.length > 2 ? 17 : text.length > 1 ? 22 : 26}px system-ui, sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, cx, cy + 1);
  return canvas.toDataURL("image/png");
}

export const SOUND_KEY = "isoteams:sound";
/** Son activé sur cet appareil (par défaut : oui). */
export function soundEnabled() {
  try {
    return localStorage.getItem(SOUND_KEY) !== "off";
  } catch {
    return true;
  }
}

/** Petit carillon à deux notes, joué sans fichier son (Web Audio). */
export function playChime() {
  try {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    const ctx = new AC();
    const t = ctx.currentTime;
    [[880, 0], [1318.5, 0.12]].forEach(([f, d]) => {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = "sine";
      o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, t + d);
      g.gain.exponentialRampToValueAtTime(0.18, t + d + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + d + 0.35);
      o.connect(g).connect(ctx.destination);
      o.start(t + d);
      o.stop(t + d + 0.4);
    });
    setTimeout(() => void ctx.close(), 800);
  } catch {
    /* son indisponible (navigateur sans interaction, mode économie) */
  }
}

/** Pastille de l'icône de l'application installée (iPhone, ordinateur ; Android affiche un point de lui-même). */
function setAppBadge(n: number) {
  const nav = navigator as Navigator & { setAppBadge?: (n?: number) => Promise<void>; clearAppBadge?: () => Promise<void> };
  if (!nav.setAppBadge || !nav.clearAppBadge) return;
  (n > 0 ? nav.setAppBadge(n) : nav.clearAppBadge()).catch(() => {});
}

/**
 * Pastille de l'onglet : « (3) Titre » et icône chiffrée ; pastille de l'icône de l'application si ce canal est actif.
 * Le nombre est relu à l'affichage de l'onglet, à chaque changement de page et toutes les 30 s (60 s en arrière-plan).
 */
export function TabBadge({ initialTotal, enabled, iconEnabled }: { initialTotal: number; enabled: boolean; iconEnabled: boolean }) {
  const [count, setCount] = useState(initialTotal);
  const [on, setOn] = useState(enabled);
  const [icon, setIcon] = useState(iconEnabled);
  const total = on ? count : 0;
  const pathname = usePathname();
  const originals = useRef<Map<HTMLLinkElement, { href: string; type: string }>>(new Map());

  // Relecture du compteur.
  useEffect(() => {
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const load = async () => {
      try {
        const r = await fetch("/api/badge", { cache: "no-store" });
        if (r.ok) {
          const d = (await r.json()) as { total: number; tab: boolean; icon: boolean };
          if (!stopped) {
            setOn(d.tab);
            setIcon(d.icon);
            setCount(d.total);
          }
        }
      } catch {
        /* hors ligne : on garde la dernière valeur */
      }
      if (!stopped) timer = setTimeout(load, document.visibilityState === "visible" ? 30_000 : 60_000);
    };
    const onVisible = () => {
      if (document.visibilityState !== "visible") return;
      clearTimeout(timer);
      load();
    };
    timer = setTimeout(load, 1_500);
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", onVisible);
    return () => {
      stopped = true;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", onVisible);
    };
  }, [pathname]);

  // Son de notification quand le nombre de non-lus augmente (désactivable dans Mon compte).
  const previous = useRef<number | null>(null);
  useEffect(() => {
    if (previous.current !== null && count > previous.current && soundEnabled()) playChime();
    previous.current = count;
  }, [count]);

  // Icône de l'application installée.
  useEffect(() => {
    setAppBadge(icon ? count : 0);
  }, [icon, count]);

  // Titre : « (n) » devant le titre de la page, conservé quand Next.js change le titre.
  useEffect(() => {
    const apply = () => {
      const base = document.title.replace(PREFIX, "");
      const next = on && total > 0 ? `(${label(total)}) ${base}` : base;
      if (document.title !== next) document.title = next;
    };
    apply();
    const obs = new MutationObserver(apply);
    obs.observe(document.head, { subtree: true, childList: true, characterData: true });
    return () => obs.disconnect();
  }, [on, total]);

  // Icône de l'onglet.
  useEffect(() => {
    let cancelled = false;
    const links = Array.from(document.querySelectorAll<HTMLLinkElement>('link[rel~="icon"]'));
    for (const l of links) if (!originals.current.has(l)) originals.current.set(l, { href: l.href, type: l.type });
    const restore = () =>
      originals.current.forEach((o, l) => {
        l.href = o.href;
        l.type = o.type;
      });
    if (!on || total <= 0 || links.length === 0) {
      restore();
      return;
    }
    const src = originals.current.get(links[0])?.href ?? "/icon.svg";
    drawFavicon(src, total).then((url) => {
      if (cancelled || !url) return;
      for (const l of links) {
        l.type = "image/png";
        l.href = url;
      }
    });
    return () => {
      cancelled = true;
    };
  }, [on, total, pathname]);

  return null;
}
