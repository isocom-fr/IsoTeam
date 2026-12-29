import type { NextConfig } from "next";

/**
 * En-têtes de sécurité de toutes les réponses (audit du 23/12/2026) :
 * - aucun site tiers ne peut afficher IsoTeams dans un cadre (clic piégé, écran « Autoriser » des agents IA) ;
 *   IsoTeams garde le droit de s'encadrer lui-même (aperçu des PDF dans la page d'un fichier) ;
 * - HTTPS imposé au navigateur, référent réduit à l'origine, type de contenu jamais deviné ;
 * - caméra, micro et position refusés (IsoTeams ne s'en sert pas).
 */
const SECURITY_HEADERS = [
  { key: "X-Frame-Options", value: "SAMEORIGIN" },
  { key: "Strict-Transport-Security", value: "max-age=31536000" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(), usb=()" },
];

/**
 * Routes qui servent un fichier déposé par une personne : elles posent leur propre politique (bac à sable, frame-ancestors).
 * Next garde l'en-tête d'ici et ignore celui de la route : la politique globale ne doit donc pas les viser (audit du 28/12/2026,
 * un SVG piégé s'exécutait avec la session de la personne). Contrôlé par tests/csp.test.ts.
 */
export const CSP_SOURCE = "/((?!api/files/|api/taches/pieces-jointes/|api/logo).*)";

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  poweredByHeader: false,
  async headers() {
    return [
      { source: "/:path*", headers: SECURITY_HEADERS },
      { source: CSP_SOURCE, headers: [{ key: "Content-Security-Policy", value: "frame-ancestors 'self'" }] },
    ];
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
