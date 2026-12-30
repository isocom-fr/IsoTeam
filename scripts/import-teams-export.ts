/**
 * Crée dans IsoTeams les comptes et les équipes de l'export Microsoft Teams (lot G) qui n'existent pas encore.
 * Données : scripts/data/teams-export-2026-12-21.json (tiré de TeamsList et UsersList, centre d'administration Teams).
 * Ce fichier contient des noms et des adresses : il n'est plus dans le dépôt (29/12/2026), à déposer sur place avant de lancer.
 *
 * - Simulation par défaut : rien n'est écrit, le rapport dit ce qui serait créé. « --appliquer » pour écrire.
 * - Relançable : un compte existant (même adresse e-mail) ou une équipe existante (même nom) n'est pas touché.
 * - Comptes créés actifs, rôle « Utilisateur », mot de passe aléatoire jamais communiqué (connexion Google) ;
 *   aucun e-mail n'est envoyé.
 * - Équipes créées avec leur description et leur confidentialité, un canal « Général », et l'administrateur
 *   (ADMIN_EMAIL, par défaut matthieu@iso-com.fr) comme propriétaire. L'export ne donne ni le nom des autres
 *   canaux ni la liste des membres : ils sont à ajouter ensuite.
 * En production : bash scripts/migrate-prod.sh scripts/import-teams-export.ts [--appliquer]
 */
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";
import { slugify, TEAM_COLORS } from "../src/lib/utils";

type Data = {
  users: { email: string; name: string }[];
  teams: { name: string; description: string; visibility: "PUBLIC" | "PRIVATE"; standardChannels: number; privateChannels: number; members: number }[];
};

const APPLY = process.argv.includes("--appliquer");
const ADMIN_EMAIL = (process.env.ADMIN_EMAIL ?? "matthieu@iso-com.fr").toLowerCase();
const data = JSON.parse(readFileSync(path.join(process.cwd(), "scripts", "data", "teams-export-2026-12-21.json"), "utf8")) as Data;
const db = new PrismaClient();

const fold = (s: string) => s.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase().trim();

async function uniqueSlug(name: string) {
  const base = slugify(name) || "equipe";
  for (let i = 0; ; i++) {
    const slug = i ? `${base}-${i + 1}` : base;
    if (!(await db.team.findUnique({ where: { slug }, select: { id: true } }))) return slug;
  }
}

async function main() {
  console.log(APPLY ? "Import de l'export Teams (écriture)" : "Simulation (rien n'est écrit ; ajoutez --appliquer pour importer)");
  const admin = await db.user.findUnique({ where: { email: ADMIN_EMAIL } });
  if (!admin) throw new Error(`Compte administrateur introuvable : ${ADMIN_EMAIL}`);

  const existingUsers = new Map((await db.user.findMany({ select: { email: true, name: true, active: true } })).map((u) => [u.email.toLowerCase(), u]));
  // Comptes supprimés depuis (audit du 28/12/2026) : leur adresse a été libérée, l'import les recréait actifs.
  const deleted = new Set(
    (await db.auditLog.findMany({ where: { action: "user.delete" }, select: { before: true } })).flatMap((r) => {
      const email = (r.before as { email?: unknown } | null)?.email;
      return typeof email === "string" ? [email.toLowerCase()] : [];
    }),
  );
  const removed = data.users.filter((u) => !existingUsers.has(u.email) && deleted.has(u.email));
  const toCreate = data.users.filter((u) => !existingUsers.has(u.email) && !deleted.has(u.email));
  for (const u of removed) console.log(`  · ${u.name} <${u.email}> a été supprimé dans IsoTeams : non recréé (à créer dans Administration si besoin)`);
  console.log(`\nComptes : ${data.users.length} dans l'export, ${data.users.length - toCreate.length - removed.length} déjà présents, ${removed.length} supprimés, ${toCreate.length} à créer.`);
  for (const u of data.users) {
    const e = existingUsers.get(u.email);
    if (e && !e.active) console.log(`  · ${e.name} <${u.email}> existe mais est désactivé (à réactiver dans Administration › Utilisateurs)`);
  }
  for (const u of toCreate) {
    console.log(`  + ${u.name} <${u.email}>`);
    if (APPLY)
      await db.user.create({
        data: {
          email: u.email,
          name: u.name,
          role: "USER",
          passwordHash: await bcrypt.hash(randomBytes(24).toString("base64url"), 10),
          avatarColor: TEAM_COLORS[Math.floor(Math.random() * TEAM_COLORS.length)],
        },
      });
  }

  const existingTeams = new Set((await db.team.findMany({ select: { name: true } })).map((t) => fold(t.name)));
  const teams = data.teams.filter((t) => !existingTeams.has(fold(t.name)));
  console.log(`\nÉquipes : ${data.teams.length} dans l'export, ${data.teams.length - teams.length} déjà présentes, ${teams.length} à créer.`);
  for (const t of teams) {
    console.log(`  + ${t.name} (privée${t.visibility === "PRIVATE" ? "" : ", publique dans Teams"}, ${t.standardChannels} canaux et ${t.privateChannels} canaux privés dans Teams, ${t.members} membres)`);
    if (!APPLY) continue;
    await db.team.create({
      data: {
        name: t.name,
        slug: await uniqueSlug(t.name),
        description: t.description?.slice(0, 200) || null,
        visibility: "PRIVATE", // toujours, même publique dans Teams (décision du 30/12/2026)
        color: TEAM_COLORS[Math.floor(Math.random() * TEAM_COLORS.length)],
        createdById: admin.id,
        memberships: { create: { userId: admin.id, role: "OWNER" } },
        channels: { create: { name: "Général", slug: "general", isDefault: true, description: "Annonces et questions pour toute l’équipe." } },
      },
    });
  }
  console.log(APPLY ? "\nImport terminé." : "\nSimulation terminée.");
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
