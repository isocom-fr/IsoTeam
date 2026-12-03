import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { GIPHY_URL_RE } from "@/lib/emojis";

/**
 * Recherche de GIF via l'API GIPHY, côté serveur : la clé GIPHY_API_KEY n'est jamais envoyée au navigateur.
 * GET /api/gifs?q=bravo&offset=0  (sans q : tendances)   GET /api/gifs?status=1 : GIF activés ?
 * Classement par défaut « g » (tout public), modifiable avec GIPHY_RATING.
 */
type GiphyImage = { url?: string; width?: string; height?: string };
type GiphyGif = { id: string; title?: string; images?: Record<string, GiphyImage> };

export async function GET(req: Request) {
  const session = await auth();
  if (!session?.user?.id) return NextResponse.json({ error: "Connectez-vous d’abord." }, { status: 401 });
  const key = process.env.GIPHY_API_KEY;
  const params = new URL(req.url).searchParams;
  if (params.has("status")) return NextResponse.json({ enabled: !!key });
  if (!key) return NextResponse.json({ error: "Les GIF ne sont pas activés sur ce serveur." }, { status: 503 });

  const q = (params.get("q") ?? "").trim().slice(0, 50);
  const offset = Math.min(Math.max(Number(params.get("offset")) || 0, 0), 4999);
  const base = (process.env.GIPHY_API_BASE ?? "https://api.giphy.com/v1").replace(/\/+$/, "");
  const url = new URL(`${base}/gifs/${q ? "search" : "trending"}`);
  url.searchParams.set("api_key", key);
  url.searchParams.set("limit", "24");
  url.searchParams.set("offset", String(offset));
  url.searchParams.set("rating", process.env.GIPHY_RATING ?? "g");
  url.searchParams.set("bundle", "messaging_non_clips");
  if (q) {
    url.searchParams.set("q", q);
    url.searchParams.set("lang", "fr");
  }

  try {
    const res = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(8000) });
    if (!res.ok) {
      console.error(`[gifs] GIPHY a répondu ${res.status}`);
      return NextResponse.json({ error: res.status === 429 ? "Trop de recherches de GIF, réessayez dans quelques minutes." : "GIPHY ne répond pas." }, { status: 502 });
    }
    const json = (await res.json()) as { data?: GiphyGif[]; pagination?: { total_count?: number; count?: number; offset?: number } };
    const gifs = (json.data ?? [])
      .map((g) => {
        const preview = g.images?.fixed_width_small ?? g.images?.fixed_width;
        const full = g.images?.fixed_height ?? g.images?.downsized ?? g.images?.original;
        return {
          id: g.id,
          title: (g.title ?? "").slice(0, 120),
          preview: preview?.url ?? "",
          url: full?.url ?? "",
          width: Number(full?.width) || 200,
          height: Number(full?.height) || 200,
        };
      })
      .filter((g) => GIPHY_URL_RE.test(g.url) && GIPHY_URL_RE.test(g.preview));
    const p = json.pagination ?? {};
    const next = (p.offset ?? offset) + (p.count ?? gifs.length);
    return NextResponse.json({ gifs, next: p.total_count && next < p.total_count ? next : null });
  } catch (err) {
    console.error("[gifs]", err);
    return NextResponse.json({ error: "GIPHY ne répond pas." }, { status: 502 });
  }
}
