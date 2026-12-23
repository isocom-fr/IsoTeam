/**
 * Lecture typée d'une réponse JSON côté navigateur (audit React du 23/12/2026) : `Response.json()` renvoie `any`,
 * ces deux fonctions donnent un type explicite et une valeur de repli si la réponse est en erreur ou illisible.
 */
export async function readJson<T>(res: Response, fallback: T): Promise<T> {
  if (!res.ok) return fallback;
  try {
    return (await res.json()) as T;
  } catch {
    return fallback;
  }
}

/** Message d'erreur renvoyé par une route d'API ({ error }), ou le texte de repli. */
export async function errorOf(res: Response, fallback: string): Promise<string> {
  const body = (await res.json().catch(() => null)) as { error?: unknown } | null;
  return typeof body?.error === "string" ? body.error : fallback;
}
