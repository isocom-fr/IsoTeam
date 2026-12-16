/** « Marie Dupont <marie@x.fr> » → « Marie Dupont » ; adresse seule → adresse. */
export function senderName(from: string) {
  const m = from.match(/^\s*"?([^"<]*?)"?\s*<([^>]+)>\s*$/);
  if (m) return m[1].trim() || m[2].trim();
  return from.trim();
}
