/** Couleurs de bandeau des annonces : celles de la charte Isocom. */
export const BANNER_COLORS = [
  { id: "navy", label: "Bleu marine", value: "#1E304F" },
  { id: "coral", label: "Corail", value: "#F2535F" },
  { id: "orange", label: "Orange", value: "#E7711B" },
  { id: "green", label: "Vert", value: "#3E7C6B" },
] as const;
export const bannerColor = (id: string | null | undefined) => BANNER_COLORS.find((c) => c.id === id)?.value ?? BANNER_COLORS[0].value;

/** Une nouvelle publication de canal doit avoir un objet (les annonces ont leur titre). */
export const SUBJECT_REQUIRED = "Ajoutez un objet à votre publication.";
