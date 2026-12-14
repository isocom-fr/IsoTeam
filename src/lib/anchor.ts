/**
 * Position fixe d'une fenêtre flottante (menu, carte, sélecteur) par rapport à son bouton :
 * elle n'est jamais coupée par une zone qui défile, et reste dans l'écran (au-dessus si la place manque en dessous).
 */
export function anchorStyle(el: Element | null, w: number, h: number, align: "left" | "right" = "left"): React.CSSProperties {
  if (!el) return {};
  const r = el.getBoundingClientRect();
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const width = Math.min(w, vw - 16);
  const left = Math.min(Math.max(8, align === "right" ? r.right - width : r.left), vw - width - 8);
  const below = vh - r.bottom;
  const top = below >= h + 8 || r.top < below ? Math.min(r.bottom + 4, vh - Math.min(h, vh - 16) - 8) : Math.max(8, r.top - h - 4);
  return { position: "fixed", left, top, width, maxHeight: vh - 16 };
}
