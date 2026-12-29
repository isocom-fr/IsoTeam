import { getLogo } from "@/lib/branding";
import { getStorage } from "@/lib/storage";

/**
 * Logo personnalisé (public : il apparaît aussi avant connexion si besoin). Une version dans l'adresse (?v=)
 * permet un long cache. SVG servi avec une politique qui bloque tout script s'il est ouvert directement.
 */
export async function GET() {
  const logo = await getLogo();
  if (!logo) return new Response("Aucun logo personnalisé.", { status: 404 });
  const data = await getStorage().get(logo.key).catch(() => null);
  if (!data) return new Response("Logo introuvable.", { status: 404 });
  return new Response(new Uint8Array(data), {
    headers: {
      "Content-Type": logo.type,
      "Cache-Control": "public, max-age=31536000, immutable",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; img-src data:; frame-ancestors 'self'; sandbox",
    },
  });
}
