import "server-only";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";

/** Libellés lisibles des types d'action du journal d'audit (lot C4). */
export const AUDIT_ACTIONS: Record<string, string> = {
  "user.create": "Compte créé",
  "user.update": "Profil modifié",
  "user.activate": "Compte réactivé",
  "user.deactivate": "Compte désactivé",
  "user.delete": "Compte supprimé",
  "app.logo": "Logo modifié",
  "app.telephony": "Téléphonie modifiée",
  "user.password": "Mot de passe réinitialisé",
  "user.access": "Accès aux équipes modifiés",
  "team.members": "Membres ajoutés à une équipe",
  "team.role": "Rôle dans une équipe modifié",
  "team.visibility": "Visibilité d’équipe modifiée",
  "team.delete": "Équipe supprimée",
  "channel.delete": "Canal supprimé",
  "channel.merge": "Canaux fusionnés",
  "policy.email": "Règles des e-mails modifiées",
  "policy.device": "Règles des notifications modifiées",
  "link.save": "Raccourci de la barre latérale enregistré",
  "link.delete": "Raccourci de la barre latérale supprimé",
  "link.move": "Raccourci de la barre latérale déplacé",
  "group.save": "Groupe de mention enregistré",
  "group.delete": "Groupe de mention supprimé",
  "files.delete": "Fichiers supprimés",
  "agenda.add": "Calendrier ajouté pour tout le monde",
  "agenda.delete": "Calendrier pour tout le monde retiré",
  "mcp.enable": "Agents IA activés ou désactivés",
  "mcp.grant": "Agents IA autorisés pour une personne",
  "mcp.revoke": "Agents IA retirés à une personne",
  "mcp.rights": "Droits d’écriture des agents IA modifiés",
  "mcp.exclude": "Équipes et canaux exclus des agents IA modifiés",
  "mcp.token.revoke": "Jeton d’agent IA révoqué",
  "auth.fail": "Échec de connexion par mot de passe",
  succession: "Nouveau responsable désigné automatiquement",
  "user.logout-all": "Déconnexion de tous les appareils",
};

export const AUDIT_FAMILIES: [string, string][] = [
  ["user", "Utilisateurs"],
  ["team", "Équipes"],
  ["channel", "Canaux"],
  ["policy", "Règles"],
  ["link", "Barre latérale"],
  ["group", "Groupes de mention"],
  ["files", "Fichiers"],
  ["agenda", "Agenda"],
  ["mcp", "Agents IA"],
  ["auth", "Connexions"],
];

type Entry = {
  actorId: string | null;
  action: keyof typeof AUDIT_ACTIONS | string;
  targetType?: string;
  targetId?: string | null;
  targetName?: string | null;
  before?: unknown;
  after?: unknown;
};

const json = (v: unknown) => (v === undefined ? undefined : (JSON.parse(JSON.stringify(v)) as Prisma.InputJsonValue));

/** Écrit une ligne dans le journal d'audit. Ne bloque jamais l'action : une erreur est seulement journalisée. */
export async function audit(e: Entry) {
  try {
    await db.auditLog.create({
      data: {
        actorId: e.actorId,
        action: e.action,
        targetType: e.targetType ?? null,
        targetId: e.targetId ?? null,
        targetName: e.targetName ?? null,
        before: json(e.before),
        after: json(e.after),
      },
    });
  } catch (err) {
    console.error("[audit]", e.action, err);
  }
}

/** Purge des lignes de plus de 2 ans (appelée une fois par jour par le réveil programmé). */
export async function purgeAudit(now = new Date()) {
  const limit = new Date(now);
  limit.setUTCFullYear(limit.getUTCFullYear() - 2);
  const { count } = await db.auditLog.deleteMany({ where: { createdAt: { lt: limit } } });
  return count;
}
