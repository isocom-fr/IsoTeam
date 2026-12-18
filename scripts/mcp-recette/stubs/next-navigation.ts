export function notFound(): never { const e = new Error("NEXT_NOT_FOUND"); (e as Error & { digest: string }).digest = "NEXT_HTTP_ERROR_FALLBACK;404"; throw e; }
export function redirect(url: string): never { const e = new Error("NEXT_REDIRECT " + url); (e as Error & { digest: string }).digest = "NEXT_REDIRECT;" + url; throw e; }
