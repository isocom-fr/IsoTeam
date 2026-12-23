import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { apiUser } from "@/lib/session";
import { isGifUrl } from "@/lib/emojis";
import type { GifStatusResponse, GifsResponse } from "@/lib/api-types";

/**
 * Recherche de GIF via l'API KLIPY, côté serveur : la clé KLIPY_API_KEY n'est jamais envoyée au navigateur.
 * GET /api/gifs?q=bravo&page=1  (sans q : tendances)   GET /api/gifs?status=1 : GIF activés ?
 * Filtre de contenu « high » (le plus strict) par défaut, modifiable avec KLIPY_CONTENT_FILTER (off, low, medium, high).
 * Doc : https://docs.klipy.com/gifs-api/gifs-search-api
 */
// Réponse KLIPY, vérifiée à la réception (champs utilisés seulement).
const KlipyFormat = z.object({ url: z.string().optional(), width: z.union([z.number(), z.string()]).optional(), height: z.union([z.number(), z.string()]).optional() });
const KlipySize = z.object({ gif: KlipyFormat.optional(), webp: KlipyFormat.optional() });
type KlipySize = z.infer<typeof KlipySize>;
const KlipyItem = z.object({
  id: z.union([z.number(), z.string()]).optional(),
  slug: z.string().optional(),
  title: z.string().optional(),
  type: z.string().optional(),
  file: z.object({ md: KlipySize.optional(), sm: KlipySize.optional(), xs: KlipySize.optional() }).optional(),
});
const KlipyResponse = z.object({ data: z.object({ data: z.array(KlipyItem).optional(), has_next: z.boolean().optional() }).optional() });

const FILTERS = ["off", "low", "medium", "high"];

/** Identifiant stable demandé par KLIPY pour chaque utilisateur, sans révéler l'identifiant interne. */
function customerId(userId: string) {
  return createHash("sha256").update(`isoteams:${userId}`).digest("hex").slice(0, 32);
}

/** WebP animé d'abord (bien plus léger que le GIF), GIF sinon. */
const pick = (s?: KlipySize) => (s?.webp?.url ? s.webp : s?.gif);

export async function GET(req: Request) {
  const user = await apiUser();
  if (!user) return NextResponse.json({ error: "Connectez-vous d’abord." }, { status: 401 });
  const userId = user.id;
  const key = process.env.KLIPY_API_KEY;
  const params = new URL(req.url).searchParams;
  if (params.has("status")) return NextResponse.json({ enabled: !!key } satisfies GifStatusResponse);
  if (!key) return NextResponse.json({ error: "Les GIF ne sont pas activés sur ce serveur." }, { status: 503 });

  const q = (params.get("q") ?? "").trim().slice(0, 50);
  const page = Math.min(Math.max(Math.floor(Number(params.get("page"))) || 1, 1), 200);
  const filter = FILTERS.includes(process.env.KLIPY_CONTENT_FILTER ?? "") ? process.env.KLIPY_CONTENT_FILTER! : "high";
  const base = (process.env.KLIPY_API_BASE ?? "https://api.klipy.com/api/v1").replace(/\/+$/, "");
  const url = new URL(`${base}/${encodeURIComponent(key)}/gifs/${q ? "search" : "trending"}`);
  url.searchParams.set("page", String(page));
  url.searchParams.set("per_page", "24");
  url.searchParams.set("customer_id", customerId(userId));
  url.searchParams.set("locale", "fr");
  url.searchParams.set("content_filter", filter);
  url.searchParams.set("format_filter", "gif,webp");
  if (q) url.searchParams.set("q", q);

  try {
    const res = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(8000) });
    if (!res.ok) {
      console.error(`[gifs] KLIPY a répondu ${res.status}`);
      return NextResponse.json({ error: res.status === 429 ? "Trop de recherches de GIF, réessayez dans quelques minutes." : "Le service de GIF ne répond pas." }, { status: 502 });
    }
    const parsed = KlipyResponse.safeParse(await res.json());
    if (!parsed.success) {
      console.error("[gifs] réponse KLIPY inattendue");
      return NextResponse.json({ error: "Le service de GIF ne répond pas." }, { status: 502 });
    }
    const json = parsed.data;
    const gifs = (json.data?.data ?? [])
      // Les publicités éventuelles (type ≠ gif) sont écartées : seuls les GIF du CDN KLIPY sont gardés.
      .filter((g) => (g.type ?? "gif") === "gif")
      .map((g) => {
        const preview = pick(g.file?.sm) ?? pick(g.file?.xs);
        const full = pick(g.file?.md) ?? pick(g.file?.sm);
        return {
          id: String(g.id ?? g.slug ?? ""),
          title: (g.title ?? "").slice(0, 120),
          preview: preview?.url ?? "",
          url: full?.url ?? "",
          width: Number(full?.width) || 200,
          height: Number(full?.height) || 200,
        };
      })
      .filter((g) => g.id && isGifUrl(g.url) && isGifUrl(g.preview));
    return NextResponse.json({ gifs, next: json.data?.has_next ? page + 1 : null } satisfies GifsResponse);
  } catch (err) {
    console.error("[gifs]", err);
    return NextResponse.json({ error: "Le service de GIF ne répond pas." }, { status: 502 });
  }
}
