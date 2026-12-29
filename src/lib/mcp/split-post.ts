/** Publication proposée : la première ligne est l'objet, le reste est le texte (objet trop long : gardé entier dans le texte). */
export function splitPost(content: string): { subject: string; text: string } {
  const [first, ...rest] = content.trim().split("\n");
  const line = first.trim();
  if (line.length > 200) return { subject: `${line.slice(0, 199).trimEnd()}…`, text: content.trim() };
  return { subject: line, text: rest.join("\n").trim() };
}
