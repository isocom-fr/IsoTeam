import Link from "next/link";
import { db } from "@/lib/db";
import { getBoardAccess } from "@/lib/tasks";
import { actionText } from "@/lib/task-history";
import { ProposalSlot } from "@/components/proposals";
import { IconBack } from "@/components/icons";
import { ActivityFeed } from "@/components/client/tasks/card-sections";
import { AutoRefresh } from "@/components/client/misc";

const person = (u: { id: string; name: string; avatarColor: string }) => ({ id: u.id, name: u.name, color: u.avatarColor });

/** Volet de droite des Notifications pour une carte : résumé, commentaires et réponse sur place. */
export async function TaskCardPane({ cardId, viewer, backHref }: { cardId: string; viewer: { id: string; name: string; avatarColor: string }; backHref: string }) {
  const card = await db.taskCard.findUnique({
    where: { id: cardId },
    include: {
      list: true,
      members: { include: { user: { select: { id: true, name: true, avatarColor: true } } } },
      comments: { orderBy: { createdAt: "desc" }, include: { user: { select: { id: true, name: true, avatarColor: true } } } },
      actions: { orderBy: { createdAt: "desc" }, take: 100, include: { user: { select: { id: true, name: true, avatarColor: true } } } },
      checklists: { select: { items: { select: { done: true } } } },
    },
  });
  const access = card ? await getBoardAccess(card.boardId, viewer).catch(() => null) : null;
  if (!card || !access) {
    return (
      <div className="flex flex-1 items-center justify-center p-8 text-sm text-muted">Cette carte n’existe plus ou ne vous est plus accessible.</div>
    );
  }
  const people = new Map<string, ReturnType<typeof person>>();
  for (const m of access.board.members) people.set(m.userId, person(m.user));
  const managers = await db.user.findMany({ where: { id: { in: access.project.managers.map((m) => m.userId) } }, select: { id: true, name: true, avatarColor: true } });
  for (const m of managers) people.set(m.id, person(m));
  const items = card.checklists.flatMap((c) => c.items);
  const entries = [
    ...card.comments.map((x) => ({ kind: "comment" as const, id: x.id, at: x.createdAt.toISOString(), who: x.user ? person(x.user) : null, text: x.text, edited: Boolean(x.editedAt), mine: x.userId === viewer.id })),
    ...card.actions.map((x) => ({ kind: "action" as const, id: x.id, at: x.createdAt.toISOString(), who: x.user ? person(x.user) : null, text: actionText(x.type, x.data) })),
  ].sort((a, b) => b.at.localeCompare(a.at));
  const href = `/taches/b/${card.boardId}?carte=${card.id}`;
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex shrink-0 items-center gap-3 border-b border-line bg-white px-3 py-2 sm:px-5">
        <Link href={backHref} className="rounded p-1 text-muted hover:bg-black/5 md:hidden" aria-label="Retour aux notifications">
          <IconBack width={20} height={20} />
        </Link>
        <div className="min-w-0 flex-1">
          <p className="truncate text-xs text-muted">{access.project.ownerId ? "Mes tâches" : access.project.name} › {access.board.name} › {card.list.name}</p>
          <h2 className="truncate font-display text-base font-bold text-navy">{card.name}</h2>
        </div>
        <Link href={href} className="btn btn-outline shrink-0 text-sm">Ouvrir la carte</Link>
      </div>
      <div className="scrollbar-thin min-h-0 flex-1 overflow-y-auto bg-paper px-4 py-4 sm:px-6">
        <div className="mx-auto max-w-2xl">
          <p className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted">
            {card.members.length > 0 && <span>Membres : {card.members.map((m) => m.user.name).join(", ")}</span>}
            {card.dueDate && <span>Échéance : {card.dueDate.toLocaleString("fr-FR", { dateStyle: "medium", timeStyle: "short", timeZone: "Europe/Paris" })}{card.dueCompleted ? " (terminée)" : ""}</span>}
            {items.length > 0 && <span>Checklists : {items.filter((i) => i.done).length}/{items.length}</span>}
          </p>
          <div className="mt-3"><ProposalSlot userId={viewer.id} where={{ cardId: card.id }} cards /></div>
          {card.description && <p className="mt-2 line-clamp-6 whitespace-pre-wrap rounded-md border border-line bg-white p-3 text-sm">{card.description}</p>}
          <ActivityFeed key={card.id} canComment={!card.trashedAt} cardId={card.id} entries={entries} people={[...people.values()].filter((p) => p.id !== viewer.id)} me={person(viewer)} canModerate={access.manager} />
        </div>
      </div>
      <AutoRefresh ms={15000} />
    </div>
  );
}
