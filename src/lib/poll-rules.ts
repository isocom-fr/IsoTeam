/** Sondages : règles pures (testables). */

export const POLL_MAX_OPTIONS = 10;

export type PollInput = { question: string; options: string[]; multiple: boolean; anonymous: boolean };

/** Nettoie et contrôle la saisie : question, 2 à 10 choix non vides et distincts. */
export function normalizePoll(raw: { question?: unknown; options?: unknown; multiple?: unknown; anonymous?: unknown }): { poll?: PollInput; error?: string } {
  const question = String(raw.question ?? "").trim().replace(/\s+/g, " ").slice(0, 200);
  if (!question) return { error: "Écrivez la question du sondage." };
  const list = Array.isArray(raw.options) ? raw.options : [];
  const options: string[] = [];
  for (const o of list) {
    const t = String(o ?? "").trim().replace(/\s+/g, " ").slice(0, 100);
    if (t && !options.some((x) => x.toLowerCase() === t.toLowerCase())) options.push(t);
  }
  if (options.length < 2) return { error: "Proposez au moins deux choix différents." };
  if (options.length > POLL_MAX_OPTIONS) return { error: `${POLL_MAX_OPTIONS} choix au plus.` };
  return { poll: { question, options, multiple: raw.multiple === true, anonymous: raw.anonymous === true } };
}

/** Contrôle d'un vote : indices existants, distincts, un seul choix si le sondage n'est pas à choix multiples. */
export function validateVote(choices: unknown, optionCount: number, multiple: boolean): { choices?: number[]; error?: string } {
  if (!Array.isArray(choices)) return { error: "Vote invalide." };
  const set = [...new Set(choices.map(Number))];
  if (set.some((n) => !Number.isInteger(n) || n < 0 || n >= optionCount)) return { error: "Choix inconnu." };
  if (!multiple && set.length > 1) return { error: "Un seul choix possible pour ce sondage." };
  return { choices: set.sort((a, b) => a - b) };
}

/** Décompte : votes par choix, nombre de votants distincts. */
export function tally(votes: { userId: string; option: number }[], optionCount: number) {
  const counts = Array.from({ length: optionCount }, () => 0);
  for (const v of votes) if (v.option >= 0 && v.option < optionCount) counts[v.option]++;
  return { counts, voters: new Set(votes.map((v) => v.userId)).size };
}

/** Texte du message qui porte le sondage (recherche, aperçu de la liste, notifications). */
export const pollBody = (question: string) => `📊 Sondage : ${question}`;
