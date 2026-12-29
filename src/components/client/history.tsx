"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";

/**
 * Charger la suite d'un historique sans recharger la page : le lien change seulement le paramètre d'adresse
 * (navigation douce, position conservée) ; il se déclenche aussi tout seul quand il devient visible.
 */
export function LoadMore({ href, label, auto = true, className = "" }: { href: string; label: string; auto?: boolean; className?: string }) {
  const router = useRouter();
  const ref = useRef<HTMLButtonElement>(null);
  const [loading, setLoading] = useState(false);
  const go = () => {
    if (loading) return;
    setLoading(true);
    router.replace(href, { scroll: false });
  };
  const goRef = useRef(go);
  useEffect(() => {
    goRef.current = go;
  });
  useEffect(() => {
    if (!auto || !ref.current) return;
    const root = ref.current.closest("[data-scroll]");
    const io = new IntersectionObserver((entries) => entries.some((e) => e.isIntersecting) && goRef.current(), { root, rootMargin: "200px" });
    io.observe(ref.current);
    return () => io.disconnect();
  }, [auto, href]);
  return (
    <button ref={ref} type="button" onClick={go} disabled={loading} className={`mx-auto block rounded-md px-3 py-1.5 text-sm font-semibold text-navy hover:bg-black/5 disabled:opacity-60 ${className}`}>
      {loading ? "Chargement…" : label}
    </button>
  );
}

/**
 * Défilement d'une conversation :
 * - à l'ouverture : message ciblé, sinon premier non-lu, sinon le bas ;
 * - messages plus anciens ajoutés en haut : la position de lecture est gardée ;
 * - nouveau message en bas : on y descend si on était déjà en bas.
 */
export function ConversationScroller({ firstId, lastId, focusId, unreadId }: { firstId: string; lastId: string; focusId?: string | null; unreadId?: string | null }) {
  const ref = useRef<HTMLDivElement>(null);
  /** État de lecture : en bas de la conversation ou non, position gardée, dernier message vu. */
  const st = useRef<{ first: string; last: string; atBottom: boolean; top: number; fromBottom: number; adjustedAt: number } | null>(null);
  const [fresh, setFresh] = useState(false);
  /** Retour dans une conversation gardée en mémoire par Next : on rejoint le premier non-lu, comme à la première ouverture. */
  const returnedAt = useRef(0);
  useLayoutEffect(() => {
    if (st.current) returnedAt.current = Date.now();
  }, []);

  // Ouverture, ajout des plus anciens en haut, arrivée d'un nouveau message.
  useLayoutEffect(() => {
    const el = ref.current?.closest("[data-scroll]") as HTMLElement | null;
    if (!el) return;
    const p = st.current;
    if (!p) {
      const target = (focusId && document.getElementById(`msg-${focusId}`)) || (unreadId && document.getElementById(`msg-${unreadId}`));
      if (target) target.scrollIntoView({ block: focusId ? "center" : "start" });
      else el.scrollTop = el.scrollHeight;
    } else if (p.first !== firstId && p.last === lastId) {
      // Plus anciens ajoutés en haut : même distance au bas qu'avant.
      el.scrollTop = el.scrollHeight - el.clientHeight - p.fromBottom;
    } else if (p.last !== lastId) {
      // Un nouveau message fait aussi glisser le premier d'une fenêtre pleine (les 50 derniers) : à tester avant, sinon
      // l'arrivée passait pour un ajout d'anciens et n'était pas signalée (audit du 28/12/2026).
      // Nouveau message : on descend si la personne était déjà en bas ou vient d'écrire ; sinon repère « Nouveaux messages ».
      const mineNow = document.getElementById(`msg-${lastId}`)?.hasAttribute("data-own");
      const unread = Date.now() - returnedAt.current < 10_000 && unreadId ? document.getElementById(`msg-${unreadId}`) : null;
      returnedAt.current = 0;
      if (unread && !mineNow) unread.scrollIntoView({ block: "start" });
      else if (p.atBottom || mineNow) el.scrollTop = el.scrollHeight;
      else {
        el.scrollTop = p.top;
        setFresh(true);
      }
    }
    const fromBottom = el.scrollHeight - el.clientHeight - el.scrollTop;
    st.current = { first: firstId, last: lastId, atBottom: fromBottom < 80, top: el.scrollTop, fromBottom, adjustedAt: Date.now() };
  }, [firstId, lastId, focusId, unreadId]);

  // Suivi de la position, et maintien de cette position quand le contenu change de hauteur
  // (rafraîchissement automatique, images, réactions, « Vu ») : collé en bas si on y était, sinon immobile.
  useEffect(() => {
    const el = ref.current?.closest("[data-scroll]") as HTMLElement | null;
    const content = el?.firstElementChild as HTMLElement | null;
    if (!el || !content) return;
    const onScroll = () => {
      const s = st.current;
      if (!s || Date.now() - s.adjustedAt < 120) return; // défilement provoqué par nos corrections
      const fromBottom = el.scrollHeight - el.clientHeight - el.scrollTop;
      s.atBottom = fromBottom < 80;
      s.top = el.scrollTop;
      s.fromBottom = fromBottom;
      if (s.atBottom) setFresh(false);
    };
    const ro = new ResizeObserver(() => {
      const s = st.current;
      if (!s) return;
      s.adjustedAt = Date.now();
      if (s.atBottom) el.scrollTop = el.scrollHeight;
      else if (Math.abs(el.scrollTop - s.top) > 1) el.scrollTop = s.top;
    });
    ro.observe(content);
    el.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      ro.disconnect();
      el.removeEventListener("scroll", onScroll);
    };
  }, []);

  return (
    <div ref={ref} className="pointer-events-none sticky bottom-2 z-10 flex justify-center">
      {fresh && (
        <button
          type="button"
          onClick={() => {
            const el = ref.current?.closest("[data-scroll]") as HTMLElement | null;
            if (el) el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
            setFresh(false);
          }}
          className="pointer-events-auto rounded-full bg-navy px-3 py-1.5 text-xs font-semibold text-white shadow-lg hover:bg-navy-600"
        >
          Nouveaux messages ↓
        </button>
      )}
    </div>
  );
}

/**
 * Repère des nouveautés, figé à l'ouverture (la lecture est marquée juste après, le repère reste jusqu'à ce qu'on parte) :
 * le premier élément [data-at] plus récent que readAt (et pas de moi) reçoit data-first-unread (conversation),
 * ou chaque élément concerné reçoit data-new (canal). Le style vient de globals.css.
 */
export function UnreadMarks({ readAt, mode }: { readAt: string | null; mode: "first" | "all" }) {
  const [since, setSince] = useState(() => (readAt ? new Date(readAt).getTime() : 0));
  const ref = useRef<HTMLSpanElement>(null);
  // Retour dans une conversation gardée en mémoire : le repère repart de la dernière lecture, pas de la première visite.
  const shown = useRef(false);
  useEffect(() => {
    if (shown.current) setSince(readAt ? new Date(readAt).getTime() : 0);
    shown.current = true;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (!since) return;
    const root = ref.current?.closest("[data-scroll]");
    if (!root) return;
    const apply = () => {
      const items = [...root.querySelectorAll<HTMLElement>("[data-at]")];
      if (mode === "first") {
        const first = items.find((i) => Number(i.dataset.at) > since && i.dataset.other === "1");
        items.forEach((i) => (i === first ? i.setAttribute("data-first-unread", "") : i.removeAttribute("data-first-unread")));
      } else items.forEach((i) => (Number(i.dataset.at) > since ? i.setAttribute("data-new", "") : i.removeAttribute("data-new")));
    };
    apply();
    const mo = new MutationObserver(apply);
    mo.observe(root, { childList: true, subtree: true });
    return () => mo.disconnect();
  }, [since, mode]);
  return <span ref={ref} hidden />;
}
