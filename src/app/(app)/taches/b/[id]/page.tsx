import Link from "next/link";
import { Suspense } from "react";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { ACTIVE_CARD, dueState, getBoardAccess, visibleBoardsWhere } from "@/lib/tasks";
import { projectBackground } from "@/lib/task-colors";
import { Avatar, PageSkeleton } from "@/components/ui";
import { Board, CardTile, DueBadge, LabelChip, type CardData, type DueInfo, type ListData } from "@/components/client/tasks/board";
import { BoardToolbar, EmptyTrashButton, ShelvedCardActions } from "@/components/client/tasks/toolbar";
import { CardModal, type CardDetail } from "@/components/client/tasks/card-modal";
import { ProposalSlot } from "@/components/proposals";
import { BoardMenu, FavoriteStar, NewBoardButton, ShareBoard } from "@/components/client/tasks/bits";
import { AutoRefresh } from "@/components/client/misc";
import { actionText } from "@/lib/task-history";

const TZ = "Europe/Paris";
const dayKey = (d: Date) => d.toLocaleDateString("fr-CA", { timeZone: TZ });
const fmtShort = new Intl.DateTimeFormat("fr-FR", { timeZone: TZ, day: "2-digit", month: "2-digit" });

function dueInfo(due: Date | null, completed: boolean, now: Date): DueInfo | null {
  if (!due) return null;
  const today = dayKey(now);
  const tomorrow = dayKey(new Date(now.getTime() + 86400000));
  const k = dayKey(due);
  const label = k === today ? "Aujourd’hui" : k === tomorrow ? "Demain" : fmtShort.format(due);
  return { label, state: dueState(due, completed, now) };
}

/** Valeur « AAAA-MM-JJTHH:MM » en heure de Paris pour <input type="datetime-local">. */
function parisLocal(d: Date) {
  const p = new Intl.DateTimeFormat("en-GB", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(d);
  const g = (t: string) => p.find((x) => x.type === t)?.value;
  return `${g("year")}-${g("month")}-${g("day")}T${g("hour")}:${g("minute")}`;
}

const person = (u: { id: string; name: string; avatarColor: string }) => ({ id: u.id, name: u.name, color: u.avatarColor });

const str = (v: string | string[] | undefined) => (typeof v === "string" ? v : "");

type Raw = { memberIds: string[]; labelIds: string[]; due: Date | null; done: boolean; text: string };

/** Filtres de l'adresse (membres, étiquettes, échéance, texte), appliqués carte par carte. */
function makeFilter(sp: Record<string, string | string[] | undefined>, meId: string, now: Date) {
  const membres = str(sp.membres).split(",").filter(Boolean).map((m) => (m === "moi" ? meId : m));
  const etiquettes = str(sp.etiquettes).split(",").filter(Boolean);
  const echeance = str(sp.echeance);
  const q = str(sp.q).trim().toLowerCase();
  const active = membres.length > 0 || etiquettes.length > 0 || Boolean(echeance) || Boolean(q);
  const today = dayKey(now);
  const week = now.getTime() + 7 * 86400000;
  const test = (c: Raw) => {
    if (membres.length && !membres.some((m) => (m === "aucun" ? c.memberIds.length === 0 : c.memberIds.includes(m)))) return false;
    if (etiquettes.length && !etiquettes.some((l) => c.labelIds.includes(l))) return false;
    if (echeance === "retard" && !(c.due && !c.done && c.due < now)) return false;
    if (echeance === "aujourdhui" && !(c.due && dayKey(c.due) === today)) return false;
    if (echeance === "semaine" && !(c.due && !c.done && c.due.getTime() >= now.getTime() && c.due.getTime() <= week)) return false;
    if (echeance === "sans" && c.due) return false;
    if (echeance === "terminee" && !(c.due && c.done)) return false;
    if (q && !c.text.includes(q)) return false;
    return true;
  };
  return { active, test };
}

function GridView({ lists, cardPrefix }: { lists: ListData[]; cardPrefix: string }) {
  const cards = lists.flatMap((l) => l.cards.map((c) => ({ c, list: l })));
  if (cards.length === 0) return <p className="m-4 rounded-md bg-white/90 p-4 text-sm text-muted">Aucune carte à afficher.</p>;
  return (
    <div className="scrollbar-thin min-h-0 flex-1 overflow-y-auto p-3 sm:p-4" data-view="grille">
      <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
        {cards.map(({ c, list }) => (
          <li key={c.id} className="space-y-1">
            <p className="truncate px-0.5 text-[11.5px] font-semibold uppercase tracking-wide text-white/85">{list.name}</p>
            <CardTile card={c} href={cardPrefix + c.id} />
          </li>
        ))}
      </ul>
    </div>
  );
}

const fmtDue = new Intl.DateTimeFormat("fr-FR", { timeZone: TZ, day: "2-digit", month: "2-digit", year: "numeric" });

function ListView({ lists, cardPrefix, fields, sort, sortHref }: { lists: ListData[]; cardPrefix: string; fields: string[]; sort: string; sortHref: (k: string) => string }) {
  let rows = lists.flatMap((l) => l.cards.map((c, i) => ({ c, list: l.name, order: i, listOrder: lists.indexOf(l) })));
  if (sort === "nom") rows = rows.sort((a, b) => a.c.name.localeCompare(b.c.name, "fr"));
  else if (sort === "echeance") rows = rows.sort((a, b) => (a.c.dueAt ?? "9999").localeCompare(b.c.dueAt ?? "9999"));
  else rows = rows.sort((a, b) => a.listOrder - b.listOrder || a.order - b.order);
  const th = (k: string, label: string) => (
    <th scope="col" className="px-3 py-2 font-semibold" aria-sort={sort === k ? "ascending" : undefined}>
      <Link href={sortHref(k)} className="hover:underline">{label}{sort === k ? " ↑" : ""}</Link>
    </th>
  );
  return (
    <div className="scrollbar-thin min-h-0 flex-1 overflow-auto p-3 sm:p-4" data-view="liste">
      <div className="overflow-x-auto rounded-lg bg-white shadow-sm">
        <table className="w-full min-w-[720px] text-sm">
          <thead className="bg-paper text-left text-xs uppercase tracking-wide text-muted">
            <tr>
              {th("nom", "Carte")}
              {th("liste", "Liste")}
              <th scope="col" className="px-3 py-2 font-semibold">Étiquettes</th>
              <th scope="col" className="px-3 py-2 font-semibold">Membres</th>
              {th("echeance", "Échéance")}
              <th scope="col" className="px-3 py-2 font-semibold">Checklist</th>
              {fields.map((f) => <th key={f} scope="col" className="px-3 py-2 font-semibold">{f}</th>)}
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {rows.length === 0 && <tr><td colSpan={6 + fields.length} className="px-3 py-6 text-center text-muted">Aucune carte à afficher.</td></tr>}
            {rows.map(({ c, list }) => (
              <tr key={c.id} className="hover:bg-paper/70" data-row={c.id}>
                <td className="max-w-[320px] px-3 py-2"><Link href={cardPrefix + c.id} scroll={false} className="font-medium text-navy hover:underline">{c.name}</Link></td>
                <td className="whitespace-nowrap px-3 py-2">{list}</td>
                <td className="px-3 py-2"><span className="flex flex-wrap gap-1">{c.labels.map((l) => <LabelChip key={l.id} name={l.name} color={l.color} />)}</span></td>
                <td className="px-3 py-2"><span className="flex -space-x-1.5">{c.members.map((m) => <Avatar key={m.id} id={m.id} name={m.name} color={m.color} size={22} />)}</span></td>
                <td className="whitespace-nowrap px-3 py-2">{c.due ? <span title={c.dueAt ? fmtDue.format(new Date(c.dueAt)) : undefined}><DueBadge due={c.due} /></span> : <span className="text-muted">—</span>}</td>
                <td className="whitespace-nowrap px-3 py-2">{c.checklist ? `${c.checklist.done}/${c.checklist.total}` : <span className="text-muted">—</span>}</td>
                {fields.map((f) => <td key={f} className="max-w-[200px] truncate px-3 py-2">{c.allFields?.[f] ?? <span className="text-muted">—</span>}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

async function BoardPage({ params, searchParams }: PageProps<"/taches/b/[id]">) {
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const user = await requireUser();
  const { board, project, manager, canEdit } = await getBoardAccess(id, user);
  const cardId = typeof sp.carte === "string" ? sp.carte : null;
  const now = new Date();
  const vue = str(sp.vue) === "grille" || str(sp.vue) === "liste" ? str(sp.vue) : "tableau";
  const panneau = str(sp.panneau) === "archives" || str(sp.panneau) === "corbeille" ? str(sp.panneau) : null;
  const filter = makeFilter(sp, user.id, now);

  // Gestionnaires et carte ouverte lus avec le reste (audit React du 23/12/2026) : un aller-retour de moins à l'ouverture d'une carte.
  const [boards, lists, labels, favorite, people, fieldDefs, shelved, managers, c] = await Promise.all([
    db.taskBoard.findMany({
      where: { projectId: project.id, ...visibleBoardsWhere(user.id, manager) },
      orderBy: { position: "asc" },
      select: { id: true, name: true, lists: { orderBy: { position: "asc" }, select: { id: true, name: true } }, members: { where: { userId: user.id }, select: { role: true } } },
    }),
    db.taskList.findMany({
      where: { boardId: board.id },
      orderBy: { position: "asc" },
      include: {
        cards: {
          where: ACTIVE_CARD,
          orderBy: { position: "asc" },
          include: {
            fieldValues: true,
            labels: { include: { label: true }, orderBy: { label: { position: "asc" } } },
            members: { include: { user: { select: { id: true, name: true, avatarColor: true } } } },
            checklists: { select: { items: { select: { done: true } } } },
            cover: { select: { id: true } },
            _count: { select: { comments: true, attachments: true } },
          },
        },
      },
    }),
    db.taskLabel.findMany({ where: { boardId: board.id }, orderBy: { position: "asc" } }),
    db.taskProjectFavorite.findUnique({ where: { projectId_userId: { projectId: project.id, userId: user.id } } }),
    manager && !project.ownerId ? db.user.findMany({ where: { active: true }, orderBy: { name: "asc" }, select: { id: true, name: true, avatarColor: true } }) : Promise.resolve([]),
    db.taskCustomField.findMany({ where: { boardId: board.id }, orderBy: { position: "asc" } }),
    db.taskCard.findMany({
      where: { boardId: board.id, OR: [{ archivedAt: { not: null } }, { trashedAt: { not: null } }] },
      orderBy: { updatedAt: "desc" },
      select: { id: true, name: true, archivedAt: true, trashedAt: true, updatedAt: true, list: { select: { name: true } } },
    }),
    db.user.findMany({ where: { active: true, id: { in: project.managers.map((m) => m.userId) } }, select: { id: true, name: true, avatarColor: true } }),
    cardId
      ? db.taskCard.findFirst({
        where: { id: cardId, boardId: board.id },
        include: {
          list: true,
          creator: { select: { name: true } },
          labels: { include: { label: true } },
          members: { include: { user: { select: { id: true, name: true, avatarColor: true } } } },
          checklists: { orderBy: { position: "asc" }, include: { items: { orderBy: { position: "asc" }, include: { assignee: { select: { id: true, name: true, avatarColor: true } } } } } },
          attachments: { orderBy: { createdAt: "desc" }, include: { creator: { select: { name: true } } } },
          comments: { orderBy: { createdAt: "desc" }, include: { user: { select: { id: true, name: true, avatarColor: true } } } },
          actions: { orderBy: { createdAt: "desc" }, take: 200, include: { user: { select: { id: true, name: true, avatarColor: true } } } },
          subscribers: { where: { userId: user.id } },
          fieldValues: true,
        },
      })
      : null,
  ]);
  const archived = shelved.filter((c) => c.archivedAt && !c.trashedAt);
  const trashed = shelved.filter((c) => c.trashedAt);
  const fieldName = new Map(fieldDefs.map((f) => [f.id, f]));

  const data: (ListData & { cards: (CardData & { dueAt: string | null; allFields: Record<string, string> })[] })[] = lists.map((l) => ({
    id: l.id,
    name: l.name,
    color: l.color,
    cards: l.cards
      .filter((c) =>
        filter.test({
          memberIds: c.members.map((m) => m.userId),
          labelIds: c.labels.map((x) => x.labelId),
          due: c.dueDate,
          done: c.dueCompleted,
          text: `${c.name}\n${c.description ?? ""}`.toLowerCase(),
        }),
      )
      .map((c) => ({
      id: c.id,
      name: c.name,
      due: dueInfo(c.dueDate, c.dueCompleted, now),
      labels: c.labels.map((x) => ({ id: x.label.id, name: x.label.name, color: x.label.color })),
      members: c.members.map((m) => person(m.user)),
      hasDescription: Boolean(c.description),
      checklist: (() => {
        const items = c.checklists.flatMap((x) => x.items);
        return items.length ? { done: items.filter((i) => i.done).length, total: items.length } : null;
      })(),
      comments: c._count.comments,
      attachments: c._count.attachments,
      cover: c.cover ? `/api/taches/pieces-jointes/${c.cover.id}?largeur=480` : null,
      stopwatch: c.stopwatchTotal > 0 || c.stopwatchStartedAt ? { total: c.stopwatchTotal, startedAt: c.stopwatchStartedAt?.toISOString() ?? null } : null,
      fields: c.fieldValues.filter((v) => fieldName.get(v.fieldId)?.showOnCard).sort((a, b) => fieldName.get(a.fieldId)!.position - fieldName.get(b.fieldId)!.position).map((v) => ({ name: fieldName.get(v.fieldId)!.name, value: v.content })),
      dueAt: c.dueDate?.toISOString() ?? null,
      allFields: Object.fromEntries(c.fieldValues.map((v) => [fieldName.get(v.fieldId)?.name ?? "", v.content])),
    })),
  }));

  // Personnes affectables à une carte : membres du tableau et gestionnaires du projet.
  const assignable = new Map<string, ReturnType<typeof person>>();
  // Comptes actifs seulement : on n'affecte pas une carte à une personne partie (audit du 28/12/2026).
  for (const m of board.members) if (m.user.active) assignable.set(m.userId, person(m.user));
  for (const m of managers) assignable.set(m.id, person(m));

  let detail: CardDetail | null = null;
  if (c) {
      detail = {
        id: c.id,
        name: c.name,
        description: c.description,
        dueLocal: c.dueDate ? parisLocal(c.dueDate) : null,
        dueCompleted: c.dueCompleted,
        due: dueInfo(c.dueDate, c.dueCompleted, now),
        listId: c.listId,
        listName: c.list.name,
        boardName: board.name,
        projectName: project.name,
        creator: c.creator?.name ?? null,
        createdAt: c.createdAt.toISOString(),
        labels: c.labels.map((x) => ({ id: x.label.id, name: x.label.name, color: x.label.color })),
        members: c.members.map((m) => person(m.user)),
        subscribed: c.subscribers.length > 0,
        coverId: c.coverAttachmentId,
        source: c.sourceUrl ? { href: c.sourceUrl, label: c.sourceLabel ?? "Message d’origine" } : null,
        checklists: c.checklists.map((cl) => ({
          id: cl.id,
          name: cl.name,
          hideCompleted: cl.hideCompleted,
          items: cl.items.map((i) => ({ id: i.id, name: i.name, done: i.done, assignee: i.assignee ? person(i.assignee) : null })),
        })),
        attachments: c.attachments.map((a) => ({ id: a.id, name: a.name, url: a.url, mimeType: a.mimeType, size: a.size, createdAt: a.createdAt.toISOString(), creator: a.creator?.name ?? null })),
        timeline: [
          ...c.comments.map((x) => ({ kind: "comment" as const, id: x.id, at: x.createdAt.toISOString(), who: x.user ? person(x.user) : null, text: x.text, edited: Boolean(x.editedAt), mine: x.userId === user.id })),
          ...c.actions.map((x) => ({ kind: "action" as const, id: x.id, at: x.createdAt.toISOString(), who: x.user ? person(x.user) : null, text: actionText(x.type, x.data) })),
        ].sort((a, b) => b.at.localeCompare(a.at)),
        stopwatch: { total: c.stopwatchTotal, startedAt: c.stopwatchStartedAt?.toISOString() ?? null },
        fields: fieldDefs.map((f) => ({ id: f.id, name: f.name, showOnCard: f.showOnCard, value: c.fieldValues.find((v) => v.fieldId === f.id)?.content ?? "" })),
        shelved: c.trashedAt ? "corbeille" : c.archivedAt ? "archive" : null,
      };
  }

  const base = `/taches/b/${board.id}`;
  // Les liens gardent la vue, les filtres et le panneau ouverts.
  const keep = new URLSearchParams();
  for (const k of ["vue", "membres", "etiquettes", "echeance", "q", "panneau", "tri"]) if (str(sp[k])) keep.set(k, str(sp[k]));
  const closeHref = keep.size ? `${base}?${keep}` : base;
  const cardPrefix = `${closeHref}${keep.size ? "&" : "?"}carte=`;
  const sortHref = (k: string) => {
    const n = new URLSearchParams(keep);
    n.set("tri", k);
    return `${base}?${n}`;
  };
  const meAsPerson = person(user);
  const shownMembers = board.members.slice(0, 5);
  const editableTargets = boards.filter((b) => manager || b.members[0]?.role === "EDITOR");

  return (
    <div className="flex min-h-0 flex-1 flex-col" style={{ background: projectBackground(project.background, project.id) }}>
      <header className="relative z-30 flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1 bg-black/25 px-3 py-2 text-white backdrop-blur-sm sm:px-4">
        <Link href="/taches" className="rounded p-1 text-white/80 hover:bg-white/15 lg:hidden" aria-label="Tous les projets">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M15 18l-6-6 6-6" /></svg>
        </Link>
        <div className="min-w-0">
          <p className="text-[11px] uppercase tracking-wider text-white/70">{project.ownerId ? "Projet personnel" : "Projet"}</p>
          <h1 className="flex items-center gap-1 truncate font-display text-lg font-bold leading-tight">
            {project.name}
            <FavoriteStar projectId={project.id} on={Boolean(favorite)} />
          </h1>
        </div>
        <nav aria-label="Tableaux du projet" className="scrollbar-thin -mx-1 flex min-w-0 max-w-full items-center gap-1 overflow-x-auto px-1 sm:ml-3">
          {boards.map((b) => (
            <Link
              key={b.id}
              href={`/taches/b/${b.id}`}
              aria-current={b.id === board.id ? "page" : undefined}
              className={`whitespace-nowrap rounded-md px-3 py-1.5 text-sm transition ${b.id === board.id ? "bg-white font-semibold text-navy" : "text-white/90 hover:bg-white/15"}`}
            >
              {b.name}
            </Link>
          ))}
          {manager && <NewBoardButton projectId={project.id} />}
        </nav>
        <div className="ml-auto flex items-center gap-2">
          {!project.ownerId && (
            <span className="hidden -space-x-1.5 md:flex" aria-label={`${board.members.length} membres`}>
              {shownMembers.map((m) => <Avatar key={m.userId} id={m.user.id} name={m.user.name} color={m.user.avatarColor} size={28} />)}
              {board.members.length > shownMembers.length && <span className="flex h-7 w-7 items-center justify-center rounded-full bg-white/30 text-xs">+{board.members.length - shownMembers.length}</span>}
            </span>
          )}
          {/* Membres du tableau, comme dans Planka (lot G) ; le projet personnel l'explique au lieu de masquer le bouton. */}
          <ShareBoard
            boardId={board.id}
            canManage={manager}
            personal={!!project.ownerId}
            members={board.members.map((m) => ({ ...person(m.user), role: m.role }))}
            people={people.map(person)}
          />
          {manager && <BoardMenu boardId={board.id} name={board.name} projectHref={`/taches/p/${project.id}/parametres`} />}
        </div>
      </header>
      <BoardToolbar
        people={[...assignable.values()].sort((a, b) => a.name.localeCompare(b.name, "fr"))}
        labels={labels.map((l) => ({ id: l.id, name: l.name, color: l.color }))}
        meId={user.id}
        archived={archived.length}
        trashed={trashed.length}
      />
      {!canEdit && <p className="bg-amber-50 px-4 py-1.5 text-center text-xs text-amber-900">Accès en lecture seule à ce tableau.</p>}
      {filter.active && vue === "tableau" && canEdit && (
        <p className="bg-white/85 px-4 py-1 text-center text-xs text-navy">Filtre actif : {data.reduce((n, l) => n + l.cards.length, 0)} carte(s) affichée(s). Le glisser-déposer est désactivé tant que le filtre est actif.</p>
      )}
      <div className="relative flex min-h-0 flex-1">
        <div className="flex min-h-0 min-w-0 flex-1 flex-col">
          {vue === "grille" ? (
            <GridView lists={data} cardPrefix={cardPrefix} />
          ) : vue === "liste" ? (
            <ListView lists={data} cardPrefix={cardPrefix} fields={fieldDefs.map((f) => f.name)} sort={str(sp.tri) || "liste"} sortHref={sortHref} />
          ) : (
            <Board boardId={board.id} lists={data} canEdit={canEdit} cardPrefix={cardPrefix} dragLocked={filter.active} />
          )}
        </div>
        {panneau && (
          <aside aria-label={panneau === "archives" ? "Cartes archivées" : "Corbeille"} className="scrollbar-thin absolute inset-x-0 bottom-0 top-auto z-20 max-h-[70vh] overflow-y-auto border-t border-line bg-white p-4 shadow-2xl sm:static sm:max-h-none sm:w-80 sm:shrink-0 sm:border-l sm:border-t-0">
            <div className="mb-3 flex items-center gap-2">
              <h2 className="font-display font-bold text-navy">{panneau === "archives" ? `Archives (${archived.length})` : `Corbeille (${trashed.length})`}</h2>
              {panneau === "corbeille" && canEdit && <span className="ml-auto"><EmptyTrashButton boardId={board.id} count={trashed.length} upTo={new Date(Math.max(0, ...trashed.map((c) => c.trashedAt!.getTime()))).toISOString()} /></span>}
              <Link href={(() => { const n = new URLSearchParams(keep); n.delete("panneau"); return n.size ? `${base}?${n}` : base; })()} aria-label="Fermer le panneau" className={`${panneau === "corbeille" && canEdit ? "" : "ml-auto"} rounded p-1 text-muted hover:bg-black/5`}>✕</Link>
            </div>
            {(panneau === "archives" ? archived : trashed).length === 0 ? (
              <p className="text-sm text-muted">{panneau === "archives" ? "Aucune carte archivée. « Archiver » range une carte terminée sans la supprimer." : "La corbeille est vide."}</p>
            ) : (
              <ul className="space-y-2">
                {(panneau === "archives" ? archived : trashed).map((c) => (
                  <li key={c.id} className="rounded-md border border-line p-2" data-shelved={c.id}>
                    <Link href={cardPrefix + c.id} scroll={false} className="block text-sm font-medium text-navy hover:underline">{c.name}</Link>
                    <p className="text-xs text-muted">{c.list.name} · {(c.trashedAt ?? c.archivedAt)!.toLocaleDateString("fr-FR", { timeZone: TZ, day: "numeric", month: "short" })}</p>
                    <div className="mt-1"><ShelvedCardActions cardId={c.id} trashed={Boolean(c.trashedAt)} canEdit={canEdit} /></div>
                  </li>
                ))}
              </ul>
            )}
          </aside>
        )}
      </div>
      {detail && (
        <CardModal
          key={detail.id}
          card={detail}
          boardId={board.id}
          closeHref={closeHref}
          cardPrefix={cardPrefix}
          canEdit={canEdit}
          labels={labels.map((l) => ({ id: l.id, name: l.name, color: l.color }))}
          people={[...assignable.values()].sort((a, b) => a.name.localeCompare(b.name, "fr"))}
          targets={editableTargets.map((b) => ({ boardId: b.id, boardName: b.name, lists: b.lists }))}
          me={meAsPerson}
          manager={manager}
          proposals={<ProposalSlot userId={user.id} where={{ cardId: detail.id }} cards />}
        />
      )}
      <AutoRefresh ms={15000} />
    </div>
  );
}

export const metadata = { title: "Tâches" };

export default function Page(props: PageProps<"/taches/b/[id]">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <BoardPage {...props} />
    </Suspense>
  );
}
