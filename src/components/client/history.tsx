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
  const prev = useRef<{ first: string; last: string; fromBottom: number; atBottom: boolean } | null>(null);
  useLayoutEffect(() => {
    const el = ref.current?.closest("[data-scroll]") as HTMLElement | null;
    if (!el) return;
    const p = prev.current;
    if (!p) {
      const target = (focusId && document.getElementById(`msg-${focusId}`)) || (unreadId && document.getElementById(`msg-${unreadId}`));
      if (target) target.scrollIntoView({ block: focusId ? "center" : "start" });
      else el.scrollTop = el.scrollHeight;
    } else if (p.first !== firstId) {
      // Plus anciens ajoutés en haut : même distance au bas qu'avant.
      el.scrollTop = el.scrollHeight - el.clientHeight - p.fromBottom;
    } else if (p.last !== lastId && p.atBottom) {
      el.scrollTop = el.scrollHeight;
    }
    const remember = () => {
      const fromBottom = el.scrollHeight - el.clientHeight - el.scrollTop;
      prev.current = { first: firstId, last: lastId, fromBottom, atBottom: fromBottom < 80 };
    };
    remember();
    el.addEventListener("scroll", remember, { passive: true });
    return () => el.removeEventListener("scroll", remember);
  }, [firstId, lastId, focusId, unreadId]);
  return <div ref={ref} />;
}

/**
 * Repère des nouveautés, figé à l'ouverture (la lecture est marquée juste après, le repère reste jusqu'à ce qu'on parte) :
 * le premier élément [data-at] plus récent que readAt (et pas de moi) reçoit data-first-unread (conversation),
 * ou chaque élément concerné reçoit data-new (canal). Le style vient de globals.css.
 */
export function UnreadMarks({ readAt, mode }: { readAt: string | null; mode: "first" | "all" }) {
  const [since] = useState(() => (readAt ? new Date(readAt).getTime() : 0));
  const ref = useRef<HTMLSpanElement>(null);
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
