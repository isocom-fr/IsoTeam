/**
 * Blocs de l'Accueil et choix de chaque personne (lot L2, comme « Personnaliser le tableau de bord » de Teams) :
 * blocs affichés et ordre, enregistrés dans User.homeLayout. Partagé entre la page, la fenêtre et l'action serveur.
 */
export const HOME_BLOCKS = [
  { id: "evenements", label: "Mes événements à venir" },
  { id: "messages", label: "Messages non lus" },
  { id: "taches", label: "Tâches qui me sont attribuées" },
  { id: "mentions", label: "@Mentions" },
  { id: "mails", label: "Mails non lus" },
  { id: "equipe", label: "Mon équipe" },
] as const;

export type HomeBlockId = (typeof HOME_BLOCKS)[number]["id"];
export type HomeLayout = { order: HomeBlockId[]; hidden: HomeBlockId[] };

const IDS = new Set<string>(HOME_BLOCKS.map((b) => b.id));
const isId = (v: unknown): v is HomeBlockId => typeof v === "string" && IDS.has(v);

/**
 * Choix enregistré remis en forme : identifiants inconnus retirés, doublons ignorés, blocs ajoutés depuis
 * (absents de l'ordre enregistré) placés à la fin et affichés.
 */
export function normalizeHomeLayout(raw: unknown): HomeLayout {
  const obj = raw && typeof raw === "object" ? (raw as { order?: unknown; hidden?: unknown }) : {};
  const order: HomeBlockId[] = [];
  for (const v of Array.isArray(obj.order) ? obj.order : []) if (isId(v) && !order.includes(v)) order.push(v);
  for (const b of HOME_BLOCKS) if (!order.includes(b.id)) order.push(b.id);
  const hidden = [...new Set((Array.isArray(obj.hidden) ? obj.hidden : []).filter(isId))];
  return { order, hidden };
}

/** Blocs à afficher, dans l'ordre choisi. */
export const visibleHomeBlocks = (layout: HomeLayout) => layout.order.filter((id) => !layout.hidden.includes(id));
