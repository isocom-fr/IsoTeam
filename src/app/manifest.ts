import type { MetadataRoute } from "next";

/** Manifeste de l'application : installation sur l'écran d'accueil (iOS, Android) et comme application de bureau. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "IsoTeams",
    short_name: "IsoTeams",
    description: "L’espace de travail des équipes Isocom.",
    lang: "fr",
    start_url: "/accueil",
    scope: "/",
    display: "standalone",
    background_color: "#ffffff",
    theme_color: "#1e304f",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
