/** Couleurs et tailles autorisées dans la mise en forme des messages (barre de l'éditeur et nettoyage serveur). */
export const FONT_COLORS = [
  { name: "Rouge", value: "#d13438" },
  { name: "Orange", value: "#ca5010" },
  { name: "Or", value: "#986f0b" },
  { name: "Vert", value: "#498205" },
  { name: "Bleu", value: "#0078d4" },
  { name: "Violet", value: "#8764b8" },
] as const;

export const HIGHLIGHTS = [
  { name: "Jaune", value: "#fff100" },
  { name: "Vert clair", value: "#c6efce" },
  { name: "Bleu clair", value: "#c7e0f4" },
  { name: "Rose", value: "#ffd6e0" },
  { name: "Orange clair", value: "#ffe0b2" },
  { name: "Gris", value: "#e1dfdd" },
] as const;

export const FONT_SIZES = [
  { name: "Petit", value: "12px" },
  { name: "Normal", value: null },
  { name: "Grand", value: "18px" },
  { name: "Très grand", value: "24px" },
] as const;

const hex = (list: readonly { value: string }[]) => new RegExp(`^(?:${list.map((c) => c.value).join("|")})$`, "i");
export const COLOR_RE = hex(FONT_COLORS);
export const HIGHLIGHT_RE = hex(HIGHLIGHTS);
export const SIZE_RE = /^(?:12|18|24)px$/;
