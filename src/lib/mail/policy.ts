import "server-only";
import { cache } from "react";
import { db } from "@/lib/db";

/** Types d'e-mails réglables : valeur par défaut et verrouillage fixés par l'administrateur, choix personnel sinon. */
export const EMAIL_KINDS = [
  { kind: "mention", field: "emailOnMention", label: "On me mentionne", help: "Quelqu’un écrit @votre nom dans un canal." },
  { kind: "reply", field: "emailOnReply", label: "On répond à mes publications", help: "Réponse à une publication que vous avez lancée ou à laquelle vous avez répondu." },
  { kind: "chat", field: "emailOnChat", label: "Je reçois un message privé", help: "Un e-mail au plus toutes les 30 minutes par conversation." },
  { kind: "teamAdded", field: "emailOnTeamAdded", label: "On m’ajoute à une équipe", help: "Un propriétaire ou un administrateur vous donne accès à une équipe." },
  { kind: "task", field: "emailOnTask", label: "Tâches", help: "On vous affecte une carte, on commente ou déplace une carte que vous suivez, on vous mentionne dans un commentaire." },
] as const;

export type EmailKind = (typeof EMAIL_KINDS)[number]["kind"];
export type EmailField = (typeof EMAIL_KINDS)[number]["field"];
export type Policy = { defaultOn: boolean; locked: boolean };
export type Policies = Record<EmailKind, Policy>;
type Prefs = Partial<Record<EmailField, boolean | null>>;

/** Lu une seule fois par requête (la mise en page et la page le demandent toutes les deux, audit React du 23/12/2026). */
export const getPolicies = cache(async (): Promise<Policies> => {
  const rows = await db.emailPolicy.findMany();
  const out = {} as Policies;
  for (const k of EMAIL_KINDS) {
    const r = rows.find((x) => x.kind === k.kind);
    out[k.kind] = { defaultOn: r?.defaultOn ?? true, locked: r?.locked ?? false };
  }
  return out;
});

/** La personne reçoit-elle ce type d'e-mail ? Verrouillé : la valeur de l'administrateur s'impose. */
export function wants(user: Prefs, kind: EmailKind, policies: Policies): boolean {
  const p = policies[kind];
  if (p.locked) return p.defaultOn;
  const field = EMAIL_KINDS.find((k) => k.kind === kind)!.field;
  return user[field] ?? p.defaultOn;
}

/** Valeurs effectives de chaque type pour l'écran « Mon compte ». */
export function effectivePrefs(user: Prefs, policies: Policies) {
  return Object.fromEntries(EMAIL_KINDS.map((k) => [k.field, wants(user, k.kind, policies)])) as Record<EmailField, boolean>;
}
