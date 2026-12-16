"use client";

import { useEffect } from "react";

/**
 * Raccourcis de réponse, comme dans Teams :
 * - Alt+R cite le message sous le pointeur (ou le dernier message reçu) ;
 * - Alt+Maj+R répond au dernier message reçu (fil du canal ouvert, ou zone de saisie de la conversation).
 * Chaque message affiché s'inscrit ici (auteur, texte, date) ; le DOM donne l'ordre et le fil (data-thread-id).
 */
export type QuoteInfo = { author: string; text: string; date?: string; mine: boolean };
const registry = new Map<string, QuoteInfo>();

export function registerMessage(id: string, info: QuoteInfo) {
  registry.set(id, info);
  return () => {
    if (registry.get(id) === info) registry.delete(id);
  };
}

/** Citation dans la zone de saisie : la conversation l'écoute ; un fil de canal aussi (threadId). */
export const QUOTE_EVENT = "isoteams:quote";
/** Ouvre la zone « Répondre » d'un fil de canal. */
export const REPLY_EVENT = "isoteams:reply";
/** Place le curseur dans la zone de saisie de la conversation. */
export const FOCUS_COMPOSER_EVENT = "isoteams:focus-composer";

const escapeHtml = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export function quoteHtml(author: string, text: string, date?: string) {
  const when = date ? new Date(date).toLocaleString("fr-FR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Paris" }).replace(",", "") : "";
  const body = text.trim().split(/\n+/).slice(0, 6).map((l) => `<p>${escapeHtml(l.slice(0, 300))}</p>`).join("");
  return `<blockquote><p><strong>${escapeHtml(author)}</strong>${when ? `  ${when}` : ""}</p>${body}</blockquote><p></p>`;
}

/** Cite un message : dans la conversation, ou dans la réponse de son fil (canal). */
export function quoteMessage(author: string, text: string, date?: string, threadId?: string) {
  const html = quoteHtml(author, text, date);
  if (!threadId) {
    window.dispatchEvent(new CustomEvent(QUOTE_EVENT, { detail: { html } }));
    return;
  }
  window.dispatchEvent(new CustomEvent(REPLY_EVENT, { detail: { threadId } }));
  // Laisse la zone « Répondre » s'ouvrir et l'éditeur se charger avant d'insérer la citation.
  setTimeout(() => window.dispatchEvent(new CustomEvent(QUOTE_EVENT, { detail: { html, threadId } })), 500);
}

const elementId = (el: Element) => el.id.replace(/^msg-/, "");

/** Écoute Alt+R et Alt+Maj+R sur toute l'application (montée une fois dans la mise en page). */
export function ReplyShortcuts() {
  useEffect(() => {
    let hovered: string | null = null;
    const onOver = (e: PointerEvent) => {
      const el = (e.target as HTMLElement | null)?.closest?.("[id^='msg-']");
      hovered = el ? elementId(el) : null;
    };
    const lastReceived = () => {
      const els = [...document.querySelectorAll<HTMLElement>("[id^='msg-']")].filter((el) => {
        const info = registry.get(elementId(el));
        return info && !info.mine && el.offsetParent !== null;
      });
      return els.at(-1) ?? null;
    };
    const onKey = (e: KeyboardEvent) => {
      if (!e.altKey || e.ctrlKey || e.metaKey || e.code !== "KeyR") return;
      e.preventDefault();
      if (e.shiftKey) {
        const el = lastReceived();
        const thread = el?.dataset.threadId;
        if (thread) window.dispatchEvent(new CustomEvent(REPLY_EVENT, { detail: { threadId: thread } }));
        else window.dispatchEvent(new Event(FOCUS_COMPOSER_EVENT));
        return;
      }
      const hoveredEl = hovered && registry.has(hovered) ? document.getElementById(`msg-${hovered}`) : null;
      const el = hoveredEl ?? lastReceived();
      if (!el) return;
      const info = registry.get(elementId(el));
      if (!info?.text) return;
      quoteMessage(info.author, info.text, info.date, el.dataset.threadId);
    };
    document.addEventListener("pointerover", onOver, { passive: true });
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerover", onOver);
      document.removeEventListener("keydown", onKey);
    };
  }, []);
  return null;
}

/** « Répondre » depuis une notification système (?repondre=1) : la zone de saisie de la page prend le curseur. */
export function FocusFromNotification() {
  useEffect(() => {
    const url = new URL(window.location.href);
    if (url.searchParams.get("repondre") !== "1") return;
    url.searchParams.delete("repondre");
    window.history.replaceState(window.history.state, "", url.toString());
    // L'éditeur se charge à la demande : on laisse un instant.
    const t = setTimeout(() => window.dispatchEvent(new Event(FOCUS_COMPOSER_EVENT)), 800);
    return () => clearTimeout(t);
  }, []);
  return null;
}
