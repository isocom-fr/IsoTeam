/**
 * Brouillons des zones de saisie, gardés dans le navigateur (localStorage) :
 * clé = utilisateur + cible (« c:<conversation> », « ch:<canal> » pour une nouvelle publication, « r:<publication> » pour une réponse).
 * Ils restent sur l'appareil où ils ont été tapés, sont effacés après 30 jours et à la déconnexion.
 */
const PREFIX = "isoteams:draft:";
const MAX_AGE = 30 * 86400_000;
export const DRAFTS_EVENT = "isoteams:drafts";

export type Draft = { html?: string; subject?: string; at: number };

/** Identifiant de la personne connectée, posé dans la page par le serveur (data-isoteams-user). */
export function draftUser() {
  if (typeof document === "undefined") return null;
  return document.querySelector("[data-isoteams-user]")?.getAttribute("data-isoteams-user") || null;
}

const keyFor = (target: string) => {
  const uid = draftUser();
  return uid ? `${PREFIX}${uid}:${target}` : null;
};

export function loadDraft(target: string): Draft | null {
  const key = keyFor(target);
  if (!key) return null;
  try {
    const d = JSON.parse(localStorage.getItem(key) ?? "null") as Draft | null;
    if (!d || Date.now() - d.at > MAX_AGE) return null;
    return d;
  } catch {
    return null;
  }
}

/** Enregistre (ou efface si vide) une partie du brouillon. */
export function saveDraft(target: string, part: Partial<Omit<Draft, "at">>) {
  const key = keyFor(target);
  if (!key) return;
  try {
    const next = { ...(loadDraft(target) ?? {}), ...part, at: Date.now() };
    const empty = !next.html?.trim() && !next.subject?.trim();
    if (empty) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(next));
    window.dispatchEvent(new Event(DRAFTS_EVENT));
  } catch {
    /* stockage plein ou indisponible : le brouillon n'est simplement pas gardé */
  }
}

export function clearDraft(target: string) {
  const key = keyFor(target);
  if (!key) return;
  try {
    localStorage.removeItem(key);
    window.dispatchEvent(new Event(DRAFTS_EVENT));
  } catch {}
}

function eachKey(fn: (key: string) => void) {
  try {
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const k = localStorage.key(i);
      if (k?.startsWith(PREFIX)) fn(k);
    }
  } catch {}
}

/** Efface tous les brouillons de cet appareil (déconnexion). */
export function clearAllDrafts() {
  eachKey((k) => localStorage.removeItem(k));
}

/** Efface les brouillons de plus de 30 jours. */
export function purgeOldDrafts() {
  eachKey((k) => {
    try {
      const d = JSON.parse(localStorage.getItem(k) ?? "null") as Draft | null;
      if (!d || Date.now() - d.at > MAX_AGE) localStorage.removeItem(k);
    } catch {
      localStorage.removeItem(k);
    }
  });
}

/** Texte brut d'un brouillon, pour l'aperçu dans la liste des conversations. */
export function draftText(target: string) {
  const html = loadDraft(target)?.html ?? "";
  return html.replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/\s+/g, " ").trim();
}
