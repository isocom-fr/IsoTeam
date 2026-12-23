/**
 * Formes des réponses des routes d'API lues par le navigateur (audit React du 23/12/2026) : la route les respecte
 * avec `satisfies`, le composant les lit avec readJson, sans `any` entre les deux.
 */
export type ApiError = { error: string };

/** GET /api/quick : recherche rapide (Ctrl+K) et personnes récentes. */
export type QuickItem = { kind: "conversation" | "canal" | "personne"; label: string; hint: string; href: string };
export type QuickRecent = { id: string; name: string; color: string };
export type QuickResponse = { items: QuickItem[]; recent: QuickRecent[] };

/** GET /api/search/suggest : messages proposés sous la barre de recherche. */
export type SuggestMessage = { id: string; author: string; at: string; text: string; where: string; href: string };
export type SuggestResponse = { results: SuggestMessage[] };

/** GET /api/gifs : statut (?status=1) ou page de résultats. */
export type Gif = { id: string; title: string; preview: string; url: string; width: number; height: number };
export type GifStatusResponse = { enabled: boolean };
export type GifsResponse = { gifs: Gif[]; next: number | null };
