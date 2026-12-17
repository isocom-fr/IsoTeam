import { tally } from "@/lib/poll-rules";

/** Données d'affichage d'un sondage pour la personne qui regarde (noms des votants seulement si non anonyme). */
export type PollView = {
  id: string;
  question: string;
  options: string[];
  multiple: boolean;
  anonymous: boolean;
  closed: boolean;
  isCreator: boolean;
  mine: number[];
  counts: number[];
  voters: number;
  names: string[][] | null;
};

export const pollInclude = { votes: { include: { user: { select: { name: true } } } } } as const;

export function pollView(
  p: { id: string; question: string; options: unknown; multiple: boolean; anonymous: boolean; closedAt: Date | null; createdById: string; votes: { userId: string; option: number; user: { name: string } }[] },
  viewerId: string,
): PollView {
  const options = Array.isArray(p.options) ? p.options.map(String) : [];
  const { counts, voters } = tally(p.votes, options.length);
  return {
    id: p.id,
    question: p.question,
    options,
    multiple: p.multiple,
    anonymous: p.anonymous,
    closed: !!p.closedAt,
    isCreator: p.createdById === viewerId,
    mine: p.votes.filter((v) => v.userId === viewerId).map((v) => v.option),
    counts,
    voters,
    names: p.anonymous ? null : options.map((_, i) => p.votes.filter((v) => v.option === i).map((v) => (v.userId === viewerId ? "Vous" : v.user.name))),
  };
}
