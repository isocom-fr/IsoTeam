"use client";

/** Émojis récents, gardés dans le navigateur (séparés du sélecteur pour ne pas charger le catalogue, audit du 23/12/2026). */
const RECENT_KEY = "isoteams:emojis-recents"; // même clé qu'avant : les récents sont conservés

export function readRecentEmojis(): string[] {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(RECENT_KEY) ?? "[]");
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string").slice(0, 24) : [];
  } catch {
    return [];
  }
}
export function pushRecentEmoji(e: string) {
  try {
    localStorage.setItem(RECENT_KEY, JSON.stringify([e, ...readRecentEmojis().filter((x) => x !== e)].slice(0, 24)));
  } catch {}
}
