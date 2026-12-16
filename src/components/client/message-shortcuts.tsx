"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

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

export function quoteHtml(author: string, text: string, date?: string, href?: string) {
  const when = date ? new Date(date).toLocaleString("fr-FR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Paris" }).replace(",", "") : "";
  const body = text.trim().split(/\n+/).slice(0, 6).map((l) => `<p>${escapeHtml(l.slice(0, 300))}</p>`).join("");
  // Lien vers le message cité (lot D3) : le bloc entier devient cliquable.
  const name = href ? `<a href="${escapeHtml(href)}">${escapeHtml(author)}</a>` : escapeHtml(author);
  return `<blockquote><p><strong>${name}</strong>${when ? `  ${when}` : ""}</p>${body}</blockquote><p></p>`;
}

/** Adresse du message cité : conversation (?m=) ou fil de canal (#msg-). */
function quotedHref(id: string | undefined, threadId: string | undefined) {
  if (!id || typeof window === "undefined") return undefined;
  const path = window.location.pathname;
  const conv = path.match(/^\/conversations\/([^/]+)/);
  if (conv) return `/conversations/${conv[1]}?m=${id}`;
  const chan = path.match(/^(\/t\/[^/]+\/[^/]+)/);
  if (chan) return `${chan[1]}/fil/${threadId ?? id}#msg-${id}`;
  return undefined;
}

/** Cite un message : dans la conversation, ou dans la réponse de son fil (canal). */
export function quoteMessage(author: string, text: string, date?: string, threadId?: string, id?: string) {
  const html = quoteHtml(author, text, date, quotedHref(id, threadId));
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
      quoteMessage(info.author, info.text, info.date, el.dataset.threadId, elementId(el));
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

/**
 * Clic sur une citation (lot D3) : va au message cité. Déjà affiché : défilement et mise en évidence ;
 * sinon ouverture de la conversation ou du fil à ce message. Les citations sans lien ne réagissent pas.
 */
export function QuoteLinks() {
  const router = useRouter();
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      const block = (e.target as HTMLElement).closest?.(".rich blockquote");
      const a = block?.querySelector<HTMLAnchorElement>(":scope > p:first-child a[href]");
      if (!block || !a) return;
      const url = new URL(a.getAttribute("href") ?? "", window.location.origin);
      if (url.origin !== window.location.origin) return;
      e.preventDefault();
      const id = url.searchParams.get("m") ?? url.hash.replace(/^#msg-/, "");
      const target = id ? document.getElementById(`msg-${id}`) : null;
      if (target) {
        target.scrollIntoView({ behavior: "smooth", block: "center" });
        target.setAttribute("data-flash", "");
        setTimeout(() => target.removeAttribute("data-flash"), 1600);
      } else router.push(url.pathname + url.search + url.hash);
    };
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, [router]);
  return null;
}
