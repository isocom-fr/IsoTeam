/**
 * Import d'une base Planka 2.x dans les Tâches d'IsoTeams.
 *
 * Usage (voir README, section « Import depuis Planka ») :
 *   PLANKA_DATABASE_URL=postgresql://…/planka DATABASE_URL=postgresql://…/isoteams \
 *     npm run import:planka -- [--fichiers /chemin/private/attachments] [--fonds /chemin/public/background-images] [--appliquer]
 *
 * - Sans --appliquer : simulation, rien n'est écrit ; le rapport dit ce qui serait importé.
 * - Relançable : chaque élément importé est noté dans ImportMap ; un second passage ne crée pas de doublon
 *   (les éléments déjà importés ne sont pas mis à jour).
 * - Personnes rapprochées par e-mail. Une personne de Planka absente d'IsoTeams devient un compte désactivé
 *   (pour garder l'auteur des cartes et commentaires) ; un administrateur peut l'activer ensuite.
 * - Notifications : seules celles des 30 derniers jours sont importées (Notifications n'affiche pas au-delà),
 *   avec leur état lu / non lu ; les plus anciennes ne sont pas importées, ce qui revient à les marquer lues.
 * - Pièces jointes : les fichiers sont lus dans le dossier « private/attachments » de Planka (--fichiers).
 * - Images de fond des projets (lot G) : lues dans le dossier « public/background-images » de Planka (--fonds),
 *   un sous-dossier par image (« original.<ext> »). Image introuvable : dégradé IsoTeams, signalé.
 *   Fichier introuvable : la pièce jointe est ignorée et signalée.
 * La base Planka n'est jamais modifiée (lecture seule).
 */
import { randomBytes, randomUUID } from "node:crypto";
import { promises as fs } from "node:fs";
import path from "node:path";
import { Prisma, PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";
import { getStorage } from "../src/lib/storage";
import { BG_IMAGE_PREFIX, GRADIENTS, LABEL_COLORS } from "../src/lib/task-colors";

type Row = Record<string, unknown>;

const args = process.argv.slice(2);
const APPLY = args.includes("--appliquer");
const filesIdx = args.indexOf("--fichiers");
const FILES_DIR = filesIdx >= 0 ? args[filesIdx + 1] : null;
const fondsIdx = args.indexOf("--fonds");
const FONDS_DIR = fondsIdx >= 0 ? args[fondsIdx + 1] : null;
const SOURCE_URL = process.env.PLANKA_DATABASE_URL;
if (!SOURCE_URL) {
  console.error("PLANKA_DATABASE_URL manquant : adresse de la base Planka restaurée (lecture seule).");
  process.exit(1);
}
if (SOURCE_URL === process.env.DATABASE_URL) {
  console.error("PLANKA_DATABASE_URL et DATABASE_URL sont identiques : l'import doit lire une autre base.");
  process.exit(1);
}

const src = new PrismaClient({ datasources: { db: { url: SOURCE_URL } } });
const db = new PrismaClient();
const NOTIF_DAYS = 30;

const report = {
  créés: {} as Record<string, number>,
  déjà: {} as Record<string, number>,
  avertissements: [] as string[],
};
const count = (k: string, already = false) => {
  const t = already ? report.déjà : report.créés;
  t[k] = (t[k] ?? 0) + 1;
};
const warn = (m: string) => report.avertissements.push(m);

const id = (v: unknown) => (v === null || v === undefined ? null : String(v));
const date = (v: unknown) => (v ? new Date(v as string) : null);
const text = (v: unknown) => (v === null || v === undefined ? "" : String(v));

async function q(sql: string): Promise<Row[]> {
  return src.$queryRawUnsafe<Row[]>(sql);
}

async function hasTable(table: string) {
  const r = await q(`select 1 from information_schema.tables where table_schema = current_schema() and table_name='${table}'`);
  return r.length > 0;
}

/** Fichier de l'image de fond Planka d'un projet (null si absent ou hors du dossier --fonds). */
async function backgroundImageFile(p: Row): Promise<{ buf: Buffer; ext: string } | null> {
  if (!FONDS_DIR || !p.background_image_id || !(await hasTable("background_image"))) return null;
  const [img] = await q(`select * from background_image where id = '${text(p.background_image_id).replace(/'/g, "")}'`);
  if (!img?.dirname) return null;
  const ext = text(img.extension || "jpg").toLowerCase().replace(/[^a-z0-9]/g, "") || "jpg";
  const root = path.resolve(FONDS_DIR);
  const file = path.resolve(root, text(img.dirname), `original.${ext}`);
  if (!file.startsWith(root + path.sep)) return null;
  const buf = await fs.readFile(file).catch(() => null);
  return buf ? { buf, ext } : null;
}

async function hasColumn(table: string, column: string) {
  const r = await q(`select 1 from information_schema.columns where table_schema = current_schema() and table_name='${table}' and column_name='${column}'`);
  return r.length > 0;
}

/* ---------- Correspondances ---------- */

const map = new Map<string, string>();
/** Importés puis supprimés dans IsoTeams : ni recréés, ni utilisés (audit du 28/12/2026 : leur suite arrêtait l'import). */
const gone = new Set<string>();
async function loadMap() {
  const rows = await db.importMap.findMany({ where: { source: { startsWith: "planka:" } } });
  const find = (kind: string, ids: string[]): Promise<{ id: string }[]> | null => {
    const q = { where: { id: { in: ids } }, select: { id: true } } as const;
    switch (kind) {
      case "project": return db.taskProject.findMany(q);
      case "board": return db.taskBoard.findMany(q);
      case "list":
      case "fallback_list": return db.taskList.findMany(q);
      case "label": return db.taskLabel.findMany(q);
      case "card": return db.taskCard.findMany(q);
      case "task_list": return db.taskChecklist.findMany(q);
      case "attachment": return db.taskAttachment.findMany(q);
      case "custom_field": return db.taskCustomField.findMany(q);
      case "comment": return db.taskComment.findMany(q);
      case "action": return db.taskAction.findMany(q);
      default: return null; // liens entre éléments, notifications, comptes : rien ne s'y rattache
    }
  };
  const byKind = new Map<string, typeof rows>();
  for (const m of rows) byKind.set(m.source, [...(byKind.get(m.source) ?? []), m]);
  for (const [source, list] of byKind) {
    const alive = new Set<string>();
    let checked = true;
    for (let i = 0; i < list.length && checked; i += 5000) {
      const found = find(source.slice("planka:".length), list.slice(i, i + 5000).map((m) => m.targetId));
      if (!found) checked = false;
      else for (const r of await found) alive.add(r.id);
    }
    for (const m of list) {
      const key = `${m.source}|${m.sourceId}`;
      if (checked && !alive.has(m.targetId)) gone.add(key);
      else map.set(key, m.targetId);
    }
  }
}
const mapped = (kind: string, sourceId: unknown) => map.get(`planka:${kind}|${id(sourceId)}`) ?? null;

/** Crée l'élément s'il n'a pas déjà été importé ; renvoie l'identifiant IsoTeams. En simulation, renvoie un identifiant fictif. */
async function once(kind: string, sourceId: unknown, create: () => Promise<string>): Promise<string> {
  const existing = mapped(kind, sourceId);
  if (existing) {
    count(kind, true);
    return existing;
  }
  if (gone.has(`planka:${kind}|${id(sourceId)}`)) {
    count("supprimés dans IsoTeams depuis (non recréés)", true);
    return "";
  }
  const target = APPLY ? await create() : `simulation-${kind}-${id(sourceId)}`;
  if (APPLY) await db.importMap.create({ data: { source: `planka:${kind}`, sourceId: id(sourceId)!, targetId: target } });
  map.set(`planka:${kind}|${id(sourceId)}`, target);
  count(kind);
  return target;
}

/* ---------- Import ---------- */

async function main() {
  console.log(APPLY ? "Import Planka : écriture dans IsoTeams." : "Import Planka : SIMULATION (ajoutez --appliquer pour écrire).");
  const isPlanka = async (client: PrismaClient) =>
    (await client.$queryRawUnsafe<Row[]>(`select 1 from information_schema.tables where table_schema = current_schema() and table_name in ('user_account', 'card', 'task_list')`)).length === 3;
  if (!(await isPlanka(src))) throw new Error("PLANKA_DATABASE_URL ne désigne pas une base Planka 2.x (tables user_account, card, task_list introuvables).");
  if (await isPlanka(db)) throw new Error("DATABASE_URL désigne une base Planka : l'import doit écrire dans la base IsoTeams.");
  await loadMap();
  const since = new Date(Date.now() - NOTIF_DAYS * 86400000);

  // Personnes
  const users = await q(`select id, email, name, username from user_account`);
  const userId = new Map<string, string>();
  const userName = new Map<string, string>(); // username Planka → nom IsoTeams (mentions)
  const placeholderHash = await bcrypt.hash(randomBytes(24).toString("hex"), 10);
  for (const u of users) {
    const email = text(u.email).trim().toLowerCase();
    const found = email ? await db.user.findUnique({ where: { email } }) : null;
    let target: string;
    if (found) {
      target = found.id;
      const prev = mapped("user", u.id);
      if (!prev && APPLY) await db.importMap.create({ data: { source: "planka:user", sourceId: id(u.id)!, targetId: target } });
      count("personnes rapprochées", Boolean(prev));
    } else {
      const already = mapped("user", u.id);
      target = await once("user", u.id, async () => {
        const created = await db.user.create({
          data: { email: email || `planka-${id(u.id)}@import.invalid`, name: text(u.name) || text(u.username) || "Ancien utilisateur", passwordHash: placeholderHash, active: false },
        });
        return created.id;
      });
      if (!already) warn(`Compte créé désactivé (absent d'IsoTeams) : ${text(u.name)} <${email}>`);
    }
    userId.set(id(u.id)!, target);
    if (u.username) userName.set(text(u.username), text(u.name));
  }
  const U = (v: unknown) => (v === null || v === undefined ? null : (userId.get(id(v)!) ?? null));

  // Projets, gestionnaires, favoris
  const projects = await q(`select * from project order by created_at`);
  for (const p of projects) {
    const bg = p.background_type === "gradient" && GRADIENTS[text(p.background_gradient)] ? text(p.background_gradient) : null;
    const image = p.background_type === "image" ? await backgroundImageFile(p) : null;
    if (p.background_type === "image" && !image) warn(`Projet « ${text(p.name)} » : image de fond introuvable${FONDS_DIR ? "" : " (option --fonds absente)"}, dégradé IsoTeams utilisé.`);
    await once("project", p.id, async () => {
      const created = await db.taskProject.create({ data: { name: text(p.name), description: p.description ? text(p.description) : null, background: bg, createdAt: date(p.created_at) ?? undefined } });
      // Image de fond (lot G) : copiée dans le stockage d'IsoTeams, comme une image envoyée depuis les paramètres du projet.
      if (image) {
        const key = `taches-fonds/${created.id}/${randomUUID()}.${image.ext === "jpeg" ? "jpg" : image.ext}`;
        const type = image.ext === "png" ? "image/png" : image.ext === "webp" ? "image/webp" : image.ext === "gif" ? "image/gif" : "image/jpeg";
        await getStorage().put(key, image.buf, type);
        await db.taskProject.update({ where: { id: created.id }, data: { background: `${BG_IMAGE_PREFIX}${key}` } });
      }
      return created.id;
    });
  }
  for (const m of await q(`select project_id, user_id from project_manager`)) {
    const projectId = mapped("project", m.project_id);
    const uid = U(m.user_id);
    if (!projectId || !uid) continue;
    await once("project_manager", `${id(m.project_id)}:${id(m.user_id)}`, async () => {
      await db.taskProjectManager.upsert({ where: { projectId_userId: { projectId, userId: uid } }, create: { projectId, userId: uid }, update: {} });
      return `${projectId}:${uid}`;
    });
  }
  for (const f of await q(`select project_id, user_id from project_favorite`)) {
    const projectId = mapped("project", f.project_id);
    const uid = U(f.user_id);
    if (!projectId || !uid) continue;
    await once("project_favorite", `${id(f.project_id)}:${id(f.user_id)}`, async () => {
      await db.taskProjectFavorite.upsert({ where: { projectId_userId: { projectId, userId: uid } }, create: { projectId, userId: uid }, update: {} });
      return `${projectId}:${uid}`;
    });
  }

  // Tableaux et membres
  for (const b of await q(`select * from board order by project_id, position`)) {
    const projectId = mapped("project", b.project_id);
    if (!projectId) continue;
    await once("board", b.id, async () => (await db.taskBoard.create({ data: { projectId, name: text(b.name), position: Number(b.position), createdAt: date(b.created_at) ?? undefined } })).id);
  }
  for (const m of await q(`select board_id, user_id, role from board_membership`)) {
    const boardId = mapped("board", m.board_id);
    const uid = U(m.user_id);
    if (!boardId || !uid) continue;
    const role = m.role === "viewer" ? "VIEWER" : "EDITOR";
    await once("board_membership", `${id(m.board_id)}:${id(m.user_id)}`, async () => {
      await db.taskBoardMember.upsert({ where: { boardId_userId: { boardId, userId: uid } }, create: { boardId, userId: uid, role }, update: {} });
      return `${boardId}:${uid}`;
    });
  }

  // Étiquettes
  for (const l of await q(`select * from label order by board_id, position`)) {
    const boardId = mapped("board", l.board_id);
    if (!boardId) continue;
    const color = LABEL_COLORS[text(l.color)] ? text(l.color) : "lagoon-blue";
    await once("label", l.id, async () => (await db.taskLabel.create({ data: { boardId, name: l.name ? text(l.name) : null, color, position: Number(l.position) } })).id);
  }

  // Listes : seules les listes « active » et « closed » deviennent des listes ; « archive » et « trash » sont des états de carte.
  const lists = await q(`select * from list order by board_id, position nulls last`);
  const shelf = new Map<string, "archive" | "trash">();
  for (const l of lists) {
    if (l.type === "archive" || l.type === "trash") {
      shelf.set(id(l.id)!, l.type as "archive" | "trash");
      continue;
    }
    const boardId = mapped("board", l.board_id);
    if (!boardId) continue;
    const color = l.color && LABEL_COLORS[text(l.color)] ? text(l.color) : null;
    await once("list", l.id, async () => (await db.taskList.create({ data: { boardId, name: text(l.name) || "Sans titre", position: Number(l.position ?? 0), color, createdAt: date(l.created_at) ?? undefined } })).id);
  }
  const firstListOf = new Map<string, string>();
  for (const l of lists) if (!shelf.has(id(l.id)!) && !firstListOf.has(id(l.board_id)!)) firstListOf.set(id(l.board_id)!, id(l.id)!);

  // Cartes
  const withDueCompleted = await hasColumn("card", "is_due_completed");
  const cards = await q(`select * from card order by board_id, position nulls last`);
  for (const c of cards) {
    const boardId = mapped("board", c.board_id);
    if (!boardId) continue;
    const state = shelf.get(id(c.list_id)!);
    // Carte archivée ou à la corbeille : on la range dans sa liste d'origine (prev_list_id) si elle existe encore.
    const listSource = state ? (id(c.prev_list_id) && mapped("list", c.prev_list_id) ? id(c.prev_list_id) : firstListOf.get(id(c.board_id)!)) : id(c.list_id);
    // Tableau sans liste utilisable : une liste « Importées de Planka », créée une seule fois (notée dans ImportMap).
    const listId =
      (listSource ? mapped("list", listSource) : null) ??
      (mapped("fallback_list", c.board_id) ||
        (await once("fallback_list", c.board_id, async () => (await db.taskList.create({ data: { boardId, name: "Importées de Planka", position: 1e9 } })).id)));
    const sw = (c.stopwatch ?? null) as { total?: number; startedAt?: string | null } | null;
    const changed = date(c.list_changed_at) ?? date(c.updated_at) ?? new Date();
    await once("card", c.id, async () =>
      (
        await db.taskCard.create({
          data: {
            boardId,
            listId: listId!,
            name: text(c.name).slice(0, 500) || "Sans titre",
            description: c.description ? text(c.description) : null,
            position: Number(c.position ?? 0),
            dueDate: date(c.due_date),
            dueCompleted: withDueCompleted ? Boolean(c.is_due_completed) : false,
            creatorId: U(c.creator_user_id),
            createdAt: date(c.created_at) ?? undefined,
            stopwatchTotal: Math.max(0, Math.round(Number(sw?.total ?? 0))),
            stopwatchStartedAt: sw?.startedAt ? new Date(sw.startedAt) : null,
            archivedAt: state === "archive" ? changed : null,
            trashedAt: state === "trash" ? changed : null,
          },
        })
      ).id,
    );
  }

  const cardUsers = async (table: string, kind: string, make: (cardId: string, uid: string, r: Row) => Promise<unknown>) => {
    for (const r of await q(`select * from ${table}`)) {
      const cardId = mapped("card", r.card_id);
      const uid = U(r.user_id);
      if (!cardId || !uid) continue;
      await once(kind, `${id(r.card_id)}:${id(r.user_id)}`, async () => {
        await make(cardId, uid, r);
        return `${cardId}:${uid}`;
      });
    }
  };
  await cardUsers("card_membership", "card_membership", (cardId, uid) => db.taskCardMember.upsert({ where: { cardId_userId: { cardId, userId: uid } }, create: { cardId, userId: uid }, update: {} }));
  await cardUsers("card_subscription", "card_subscription", (cardId, uid) => db.taskCardSubscription.upsert({ where: { cardId_userId: { cardId, userId: uid } }, create: { cardId, userId: uid }, update: {} }));
  for (const r of await q(`select card_id, label_id from card_label`)) {
    const cardId = mapped("card", r.card_id);
    const labelId = mapped("label", r.label_id);
    if (!cardId || !labelId) continue;
    await once("card_label", `${id(r.card_id)}:${id(r.label_id)}`, async () => {
      await db.taskCardLabel.upsert({ where: { cardId_labelId: { cardId, labelId } }, create: { cardId, labelId }, update: {} });
      return `${cardId}:${labelId}`;
    });
  }

  // Checklists (task_list / task)
  const withHide = await hasColumn("task_list", "hide_completed_tasks");
  for (const t of await q(`select * from task_list order by card_id, position`)) {
    const cardId = mapped("card", t.card_id);
    if (!cardId) continue;
    await once("task_list", t.id, async () => (await db.taskChecklist.create({ data: { cardId, name: text(t.name) || "Checklist", position: Number(t.position), hideCompleted: withHide ? Boolean(t.hide_completed_tasks) : false, createdAt: date(t.created_at) ?? undefined } })).id);
  }
  for (const t of await q(`select * from task order by task_list_id, position`)) {
    const checklistId = mapped("task_list", t.task_list_id);
    if (!checklistId) continue;
    await once("task", t.id, async () => (await db.taskChecklistItem.create({ data: { checklistId, name: text(t.name) || "—", position: Number(t.position), done: Boolean(t.is_completed), assigneeId: U(t.assignee_user_id), createdAt: date(t.created_at) ?? undefined } })).id);
  }

  // Pièces jointes
  const storage = APPLY ? getStorage() : null;
  for (const a of await q(`select a.*, c.board_id from attachment a join card c on c.id = a.card_id order by a.created_at`)) {
    const cardId = mapped("card", a.card_id);
    const boardId = mapped("board", a.board_id);
    if (!cardId || !boardId) continue;
    const data = (a.data ?? {}) as { url?: string; uploadedFileId?: string; fileReferenceId?: string; filename?: string; mimeType?: string | null; size?: number };
    if (a.type === "link") {
      if (!data.url || !/^https?:\/\//i.test(data.url)) {
        warn(`Lien ignoré (adresse invalide) : ${text(a.name)}`);
        continue;
      }
      await once("attachment", a.id, async () => (await db.taskAttachment.create({ data: { cardId, creatorId: U(a.creator_user_id), name: text(a.name).slice(0, 200), url: data.url, createdAt: date(a.created_at) ?? undefined } })).id);
      continue;
    }
    const fileId = data.uploadedFileId ?? data.fileReferenceId;
    if (mapped("attachment", a.id)) {
      count("attachment", true);
      continue;
    }
    if (!FILES_DIR) {
      warn(`Fichier non importé (option --fichiers absente) : ${text(a.name)}`);
      continue;
    }
    const root = path.resolve(FILES_DIR);
    const candidate = fileId && data.filename ? path.resolve(root, String(fileId), data.filename) : null;
    // Un nom de fichier contenant « .. » ne doit pas faire lire un fichier hors du dossier des pièces jointes.
    const filePath = candidate && candidate.startsWith(root + path.sep) ? candidate : null;
    if (candidate && !filePath) {
      warn(`Nom de fichier refusé (sort du dossier --fichiers), pièce jointe ignorée : ${text(a.name)}`);
      continue;
    }
    const buf = filePath ? await fs.readFile(filePath).catch(() => null) : null;
    if (!buf) {
      warn(`Fichier introuvable, pièce jointe ignorée : ${text(a.name)} (${filePath ?? "chemin inconnu"})`);
      continue;
    }
    await once("attachment", a.id, async () => {
      const ext = data.filename!.includes(".") ? "." + data.filename!.split(".").pop()!.toLowerCase().replace(/[^a-z0-9]/g, "") : "";
      const key = `taches/${boardId}/${cardId}/${randomUUID()}${ext}`;
      await storage!.put(key, buf, data.mimeType || "application/octet-stream");
      return (await db.taskAttachment.create({ data: { cardId, creatorId: U(a.creator_user_id), name: text(a.name).slice(0, 200), mimeType: data.mimeType || "application/octet-stream", size: buf.length, storageKey: key, createdAt: date(a.created_at) ?? undefined } })).id;
    });
  }
  // Couvertures
  if (APPLY) {
    for (const c of cards) {
      if (!c.cover_attachment_id) continue;
      const cardId = mapped("card", c.id);
      const att = mapped("attachment", c.cover_attachment_id);
      if (cardId && att) await db.taskCard.update({ where: { id: cardId }, data: { coverAttachmentId: att } }).catch((e: Error) => warn(`Couverture non appliquée (carte « ${text(c.name)} ») : ${e.message.split("\n").pop()}`));
    }
  }

  // Champs personnalisés : groupes de tableau → champs du tableau ; groupes propres à une carte → ajoutés à la description.
  const groups = await q(`select g.*, bg.name as base_name from custom_field_group g left join base_custom_field_group bg on bg.id = g.base_custom_field_group_id order by g.position`);
  const fields = await q(`select * from custom_field order by position`);
  const values = await q(`select * from custom_field_value`);
  const boardGroups = new Map<string, Row[]>();
  for (const g of groups) if (g.board_id) boardGroups.set(id(g.board_id)!, [...(boardGroups.get(id(g.board_id)!) ?? []), g]);
  const fieldsOf = (g: Row) => fields.filter((f) => id(f.custom_field_group_id) === id(g.id) || (g.base_custom_field_group_id && id(f.base_custom_field_group_id) === id(g.base_custom_field_group_id)));
  const groupName = (g: Row) => text(g.name ?? g.base_name);
  for (const [planBoard, gs] of boardGroups) {
    const boardId = mapped("board", planBoard);
    if (!boardId) continue;
    let pos = 0;
    for (const g of gs) {
      for (const f of fieldsOf(g)) {
        const name = (gs.length > 1 && groupName(g) ? `${groupName(g)} › ${text(f.name)}` : text(f.name)).slice(0, 80);
        pos += 65536;
        const position = pos;
        await once("custom_field", `${id(g.id)}:${id(f.id)}`, async () => (await db.taskCustomField.create({ data: { boardId, name, position, showOnCard: Boolean(f.show_on_front_of_card) } })).id);
      }
    }
  }
  const cardExtras = new Map<string, { lines: string[]; valueIds: string[] }>();
  for (const v of values) {
    const cardId = mapped("card", v.card_id);
    if (!cardId) continue;
    const g = groups.find((x) => id(x.id) === id(v.custom_field_group_id));
    const f = fields.find((x) => id(x.id) === id(v.custom_field_id));
    if (!g || !f || !text(v.content)) continue;
    if (g.board_id) {
      const fieldId = mapped("custom_field", `${id(g.id)}:${id(f.id)}`);
      if (!fieldId) continue;
      await once("custom_field_value", id(v.id), async () => {
        await db.taskCustomFieldValue.upsert({ where: { cardId_fieldId: { cardId, fieldId } }, create: { cardId, fieldId, content: text(v.content).slice(0, 2000) }, update: {} });
        return `${cardId}:${fieldId}`;
      });
    } else if (mapped("custom_field_value", v.id)) {
      count("custom_field_value", true);
    } else {
      const extra = cardExtras.get(cardId) ?? { lines: [], valueIds: [] };
      extra.lines.push(`${groupName(g) ? `${groupName(g)} › ` : ""}${text(f.name)} : ${text(v.content)}`);
      extra.valueIds.push(id(v.id)!);
      cardExtras.set(cardId, extra);
    }
  }
  for (const [cardId, { lines, valueIds }] of cardExtras) {
    if (APPLY) {
      const card = await db.taskCard.findUnique({ where: { id: cardId } });
      if (!card) continue;
      await db.taskCard.update({ where: { id: cardId }, data: { description: `${card.description ? card.description + "\n\n" : ""}Champs (Planka) :\n${lines.join("\n")}` } });
    }
    // Noté après l'écriture : une interruption avant ne fait pas perdre ces valeurs au passage suivant.
    for (const valueId of valueIds) await once("custom_field_value", valueId, async () => cardId);
  }

  // Commentaires : les mentions « @[username](id) » de Planka deviennent « @Prénom Nom ».
  const mention = (t: string) =>
    t.replace(/@\[([^\]]+)\]\((\d+)\)/g, (_, uname: string, uid: string) => {
      const target = users.find((u) => id(u.id) === uid);
      return `@${target ? text(target.name) : (userName.get(uname) ?? uname)}`;
    });
  for (const c of await q(`select * from comment order by created_at`)) {
    const cardId = mapped("card", c.card_id);
    if (!cardId) continue;
    const created = date(c.created_at) ?? new Date();
    const updated = date(c.updated_at);
    await once("comment", c.id, async () => (await db.taskComment.create({ data: { cardId, userId: U(c.user_id), text: mention(text(c.text)), createdAt: created, editedAt: updated && updated.getTime() - created.getTime() > 60000 ? updated : null } })).id);
  }

  // Historique
  const actionMap: Record<string, (d: Row) => [string, Prisma.InputJsonValue]> = {
    createCard: (d) => ["createCard", { list: text((d.list as Row | undefined)?.name) }],
    moveCard: (d) => ["moveCard", { fromList: text((d.fromList as Row | undefined)?.name), toList: text((d.toList as Row | undefined)?.name) }],
    addMemberToCard: (d) => ["addMember", { name: text((d.user as Row | undefined)?.name) }],
    removeMemberFromCard: (d) => ["removeMember", { name: text((d.user as Row | undefined)?.name) }],
    completeTask: (d) => ["completeItem", { item: text((d.task as Row | undefined)?.name) }],
    uncompleteTask: (d) => ["uncompleteItem", { item: text((d.task as Row | undefined)?.name) }],
  };
  for (const a of await q(`select * from action order by created_at`)) {
    const cardId = mapped("card", a.card_id);
    const conv = actionMap[text(a.type)];
    if (!cardId || !conv) continue;
    const [type, data] = conv((a.data ?? {}) as Row);
    await once("action", a.id, async () => (await db.taskAction.create({ data: { cardId, userId: U(a.user_id), type, data, createdAt: date(a.created_at) ?? undefined } })).id);
  }

  // Notifications des 30 derniers jours, avec leur état lu / non lu
  const notifType: Record<string, string> = { moveCard: "moveCard", commentCard: "comment", addMemberToCard: "addMember", mentionInComment: "mention" };
  const notifs = await q(`select * from notification where created_at >= '${since.toISOString()}' order by created_at`);
  for (const n of notifs) {
    const cardId = mapped("card", n.card_id);
    const uid = U(n.user_id);
    const type = notifType[text(n.type)];
    if (!cardId || !uid || !type) continue;
    const d = (n.data ?? {}) as Row;
    await once("notification", n.id, async () => {
      const created = await db.taskNotification.create({
        data: {
          userId: uid,
          creatorId: U(n.creator_user_id),
          cardId,
          commentId: n.comment_id ? mapped("comment", n.comment_id) : null,
          actionId: n.action_id ? mapped("action", n.action_id) : null,
          type,
          data: type === "moveCard" ? { toList: text((d.toList as Row | undefined)?.name), fromList: text((d.fromList as Row | undefined)?.name) } : {},
          createdAt: date(n.created_at) ?? undefined,
        },
      });
      // État explicite : sans lui, une notification antérieure à la création du compte IsoTeams paraîtrait lue.
      await db.activityState.upsert({ where: { userId_key: { userId: uid, key: `t-${created.id}` } }, create: { userId: uid, key: `t-${created.id}`, read: Boolean(n.is_read) }, update: { read: Boolean(n.is_read) } });
      return created.id;
    });
  }
  const older = await q(`select count(*)::int as n from notification where created_at < '${since.toISOString()}'`);
  if (Number(older[0]?.n ?? 0) > 0) report.créés["notifications anciennes ignorées (considérées lues)"] = Number(older[0].n);

  const LABELS: Record<string, string> = {
    user: "comptes créés (désactivés)", "personnes rapprochées": "personnes rapprochées par e-mail", project: "projets", project_manager: "gestionnaires de projet", project_favorite: "favoris",
    fallback_list: "listes « Importées de Planka » (tableaux sans liste)", board: "tableaux", board_membership: "membres de tableau", label: "étiquettes", list: "listes", card: "cartes",
    card_membership: "membres de carte", card_subscription: "abonnements", card_label: "étiquettes posées", task_list: "checklists",
    task: "éléments de checklist", attachment: "pièces jointes", custom_field: "champs personnalisés", custom_field_value: "valeurs de champs",
    comment: "commentaires", action: "entrées d'historique", notification: "notifications (30 derniers jours)",
  };
  const show = (t: Record<string, number>) => { for (const [k, v] of Object.entries(t)) console.log(`  ${LABELS[k] ?? k} : ${v}`); };
  console.log(APPLY ? "\nImportés :" : "\nSeraient importés :");
  show(report.créés);
  if (Object.keys(report.déjà).length) {
    console.log("Déjà importés lors d'un passage précédent (inchangés) :");
    show(report.déjà);
  }
  if (report.avertissements.length) {
    console.log(`Avertissements (${report.avertissements.length}) :`);
    for (const w of report.avertissements.slice(0, 200)) console.log(`  - ${w}`);
    if (report.avertissements.length > 200) console.log(`  … et ${report.avertissements.length - 200} autres`);
  }
  console.log(APPLY ? "\nImport terminé." : "\nSimulation terminée : rien n'a été écrit. Relancez avec --appliquer.");
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(async () => {
    await src.$disconnect();
    await db.$disconnect();
  });
