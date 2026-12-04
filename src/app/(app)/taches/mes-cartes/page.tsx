import Link from "next/link";
import { Suspense } from "react";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { dueState } from "@/lib/tasks";
import { projectBackground } from "@/lib/task-colors";
import { EmptyState, PageSkeleton } from "@/components/ui";
import { LabelChip } from "@/components/client/tasks/board";

export const metadata = { title: "Cartes qui me sont attribuées · Tâches" };

const fmt = new Intl.DateTimeFormat("fr-FR", { timeZone: "Europe/Paris", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
const DUE: Record<string, string> = { done: "text-green-800", late: "font-semibold text-red-700", soon: "font-semibold text-amber-800", later: "text-muted" };

/** Cartes où je suis membre, sur les tableaux auxquels j'ai encore accès ; échéances proches en premier. */
async function MyCards() {
  const user = await requireUser();
  const cards = await db.taskCard.findMany({
    where: {
      members: { some: { userId: user.id } },
      archivedAt: null,
      trashedAt: null,
      board: {
        project: { OR: [{ ownerId: user.id }, { ownerId: null }] },
        OR: [{ members: { some: { userId: user.id } } }, { project: { managers: { some: { userId: user.id } } } }],
      },
    },
    orderBy: [{ dueCompleted: "asc" }, { dueDate: { sort: "asc", nulls: "last" } }, { updatedAt: "desc" }],
    take: 300,
    include: { list: true, board: { include: { project: true } }, labels: { include: { label: true } } },
  });
  const now = new Date();
  return (
    <div className="min-h-0 flex-1 overflow-y-auto bg-paper">
      <div className="mx-auto max-w-4xl p-4 sm:p-6">
        <h1 className="mb-4 font-display text-xl font-bold text-navy">Cartes qui me sont attribuées</h1>
        {cards.length === 0 ? (
          <EmptyState title="Aucune carte">Les cartes dont vous êtes membre apparaîtront ici.</EmptyState>
        ) : (
          <ul className="space-y-2">
            {cards.map((c) => (
              <li key={c.id}>
                <Link href={`/taches/b/${c.boardId}?carte=${c.id}`} className="card flex items-center gap-3 p-3 hover:ring-2 hover:ring-navy/20">
                  <span className="h-10 w-1.5 shrink-0 rounded-full" style={{ background: projectBackground(c.board.project.background) }} aria-hidden="true" />
                  <span className="min-w-0 flex-1">
                    {c.labels.length > 0 && <span className="mb-1 flex flex-wrap gap-1">{c.labels.map((l) => <LabelChip key={l.labelId} name={l.label.name} color={l.label.color} />)}</span>}
                    <span className="block truncate font-medium">{c.name}</span>
                    <span className="block truncate text-xs text-muted">{c.board.project.name} › {c.board.name} › {c.list.name}</span>
                  </span>
                  {c.dueDate && (
                    <span className={`shrink-0 text-xs ${DUE[dueState(c.dueDate, c.dueCompleted, now)]}`}>
                      {c.dueCompleted ? "✓ " : ""}{fmt.format(c.dueDate)}
                    </span>
                  )}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

export default function Page() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <MyCards />
    </Suspense>
  );
}
