/** Texte de l'historique d'une carte (« a déplacé cette carte… »), en heure de Paris. */
export function actionText(type: string, raw: unknown): string {
  const d = (raw ?? {}) as Record<string, string | boolean | undefined>;
  // Action faite par un agent IA au nom de la personne (lot E3 bis) : « Matthieu Alliot (via Claude Code bureau) a … ».
  const via = typeof d.via === "string" && d.via ? `(via ${d.via}) ` : "";
  return via + baseText(type, d);
}

const before = (v: unknown) => (typeof v === "string" && v ? ` (avant : ${new Date(v).toLocaleString("fr-FR", { dateStyle: "long", timeStyle: "short", timeZone: "Europe/Paris" })})` : "");

function baseText(type: string, d: Record<string, string | boolean | undefined>): string {
  const q = (s: unknown) => `« ${String(s ?? "")} »`;
  switch (type) {
    case "createCard":
      return `a créé cette carte${d.list ? ` dans ${q(d.list)}` : ""}${d.fromMessage ? " à partir d’un message" : ""}`;
    case "moveCard":
      return `a déplacé cette carte de ${q(d.fromList)} vers ${q(d.toList)}${d.toBoard ? ` (tableau ${q(d.toBoard)})` : ""}`;
    case "addMember":
      return `a affecté ${d.name || "une personne"} à cette carte`;
    case "removeMember":
      return `a retiré ${d.name || "une personne"} de cette carte`;
    case "setDue":
      return `a fixé l’échéance au ${d.due ? new Date(String(d.due)).toLocaleString("fr-FR", { dateStyle: "long", timeStyle: "short", timeZone: "Europe/Paris" }) : "?"}${before(d.previous)}`;
    case "removeDue":
      return `a retiré l’échéance${before(d.previous)}`;
    case "completeDue":
      return "a marqué l’échéance comme terminée";
    case "uncompleteDue":
      return "a marqué l’échéance comme non terminée";
    case "addAttachment":
      return `a joint ${q(d.name)}`;
    case "completeItem":
      return `a terminé ${q(d.item)}`;
    case "uncompleteItem":
      return `a rouvert ${q(d.item)}`;
    case "rename":
      return `a renommé la carte (${q(d.from)} → ${q(d.to)})`;
    case "archiveCard":
      return "a archivé cette carte";
    case "trashCard":
      return "a mis cette carte à la corbeille";
    case "restoreCard":
      return "a restauré cette carte";
    case "addItem":
      return `a ajouté ${q(d.item)} à la checklist${d.checklist ? ` ${q(d.checklist)}` : ""}`;
    case "describe":
      // Modification par un agent IA : le texte remplacé reste lisible ici (audit du 28/12/2026 : il était perdu).
      return `a modifié la description${typeof d.previous === "string" ? (d.previous ? `. Texte précédent : ${q(d.previous)}` : " (vide avant)") : ""}`;
    default:
      return "a modifié cette carte";
  }
}
