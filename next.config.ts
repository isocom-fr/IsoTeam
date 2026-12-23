import type { NextConfig } from "next";

/**
 * En-têtes de sécurité de toutes les réponses (audit du 23/12/2026) :
 * - aucun site tiers ne peut afficher IsoTeams dans un cadre (clic piégé, écran « Autoriser » des agents IA) ;
 *   IsoTeams garde le droit de s'encadrer lui-même (aperçu des PDF dans la page d'un fichier) ;
 * - HTTPS imposé au navigateur, référent réduit à l'origine, type de contenu jamais deviné ;
 * - caméra, micro et position refusés (IsoTeams ne s'en sert pas).
 */
const SECURITY_HEADERS = [
  { key: "Content-Security-Policy", value: "frame-ancestors 'self'" },
  { key: "X-Frame-Options", value: "SAMEORIGIN" },
  { key: "Strict-Transport-Security", value: "max-age=31536000" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(), usb=()" },
];

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  poweredByHeader: false,
  async headers() {
    return [{ source: "/:path*", headers: SECURITY_HEADERS }];
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
