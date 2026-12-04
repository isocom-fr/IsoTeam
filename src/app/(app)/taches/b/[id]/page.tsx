import Link from "next/link";
import { Suspense } from "react";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { dueState, getBoardAccess, visibleBoardsWhere } from "@/lib/tasks";
import { projectBackground } from "@/lib/task-colors";
import { Avatar, PageSkeleton } from "@/components/ui";
import { Board, type DueInfo, type ListData } from "@/components/client/tasks/board";
import { CardModal, type CardDetail } from "@/components/client/tasks/card-modal";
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

async function BoardPage({ params, searchParams }: PageProps<"/taches/b/[id]">) {
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const user = await requireUser();
  const { board, project, manager, canEdit } = await getBoardAccess(id, user);
  const cardId = typeof sp.carte === "string" ? sp.carte : null;
  const now = new Date();

  const [boards, lists, labels, favorite, people] = await Promise.all([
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
          orderBy: { position: "asc" },
          include: {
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
  ]);

  const data: ListData[] = lists.map((l) => ({
    id: l.id,
    name: l.name,
    color: l.color,
    cards: l.cards.map((c) => ({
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
      cover: c.cover ? `/api/taches/pieces-jointes/${c.cover.id}` : null,
    })),
  }));

  // Personnes affectables à une carte : membres du tableau et gestionnaires du projet.
  const managers = await db.user.findMany({ where: { id: { in: project.managers.map((m) => m.userId) } }, select: { id: true, name: true, avatarColor: true } });
  const assignable = new Map<string, ReturnType<typeof person>>();
  for (const m of board.members) assignable.set(m.userId, person(m.user));
  for (const m of managers) assignable.set(m.id, person(m));

  let detail: CardDetail | null = null;
  if (cardId) {
    const c = await db.taskCard.findFirst({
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
      },
    });
    if (c)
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
      };
  }

  const base = `/taches/b/${board.id}`;
  const shownMembers = board.members.slice(0, 5);
  const editableTargets = boards.filter((b) => manager || b.members[0]?.role === "EDITOR");

  return (
    <div className="flex min-h-0 flex-1 flex-col" style={{ background: projectBackground(project.background) }}>
      <header className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1 bg-black/25 px-3 py-2 text-white backdrop-blur-sm sm:px-4">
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
              {shownMembers.map((m) => <Avatar key={m.userId} name={m.user.name} color={m.user.avatarColor} size={28} />)}
              {board.members.length > shownMembers.length && <span className="flex h-7 w-7 items-center justify-center rounded-full bg-white/30 text-xs">+{board.members.length - shownMembers.length}</span>}
            </span>
          )}
          {!project.ownerId && (
            <ShareBoard
              boardId={board.id}
              canManage={manager}
              personal={false}
              members={board.members.map((m) => ({ ...person(m.user), role: m.role }))}
              people={people.map(person)}
            />
          )}
          {manager && <BoardMenu boardId={board.id} name={board.name} projectHref={`/taches/p/${project.id}/parametres`} />}
        </div>
      </header>
      {!canEdit && <p className="bg-amber-50 px-4 py-1.5 text-center text-xs text-amber-900">Accès en lecture seule à ce tableau.</p>}
      <Board boardId={board.id} lists={data} canEdit={canEdit} baseHref={base} />
      {detail && (
        <CardModal
          card={detail}
          boardId={board.id}
          closeHref={base}
          canEdit={canEdit}
          labels={labels.map((l) => ({ id: l.id, name: l.name, color: l.color }))}
          people={[...assignable.values()].sort((a, b) => a.name.localeCompare(b.name, "fr"))}
          targets={editableTargets.map((b) => ({ boardId: b.id, boardName: b.name, lists: b.lists }))}
          me={person(user)}
          manager={manager}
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
