import Link from "next/link";
import { Suspense } from "react";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { visibleProjectsWhere } from "@/lib/tasks";
import { projectBackground } from "@/lib/task-colors";
import { Skeleton } from "@/components/ui";
import { ChannelLink } from "@/components/client/nav";
import { IconPlus } from "@/components/icons";
import { CollapsiblePanel, PanelToggle } from "@/components/client/collapsible-panel";

/** Panneau « Tâches » : vues, projets et leurs tableaux visibles. */
async function TasksPanel() {
  const user = await requireUser();
  const projects = await db.taskProject.findMany({
    where: visibleProjectsWhere(user.id),
    orderBy: { name: "asc" },
    include: {
      managers: { where: { userId: user.id }, select: { userId: true } },
      boards: { orderBy: { position: "asc" }, select: { id: true, name: true, members: { where: { userId: user.id }, select: { userId: true } } } },
    },
  });
  const shared = projects.filter((p) => !p.ownerId);
  return (
    <div className="flex h-full flex-col">
      <div className="flex h-14 shrink-0 items-center justify-between px-4">
        <h1 className="screen-title">Tâches</h1>
        <span className="flex items-center gap-0.5">
          <Link href="/taches?nouveau=1" className="rounded p-1.5 text-muted hover:bg-black/5 hover:text-text" title="Créer un projet" aria-label="Créer un projet">
            <IconPlus width={18} height={18} />
          </Link>
          {/* Replier la colonne (lot H), à droite du « + ». */}
          <PanelToggle />
        </span>
      </div>
      <nav className="scrollbar-thin flex-1 overflow-y-auto px-2 pb-4" aria-label="Projets et tableaux">
        <ChannelLink href="/taches" exact><span aria-hidden="true">▦</span> Tous les projets</ChannelLink>
        <ChannelLink href="/taches/mes-taches"><span className="h-2.5 w-2.5 rounded-sm bg-navy" aria-hidden="true" /> Mes tâches <span className="ml-auto text-[11px] font-normal text-muted">personnel</span></ChannelLink>
        <ChannelLink href="/taches/mes-cartes"><span aria-hidden="true">★</span> Cartes qui me sont attribuées</ChannelLink>
        {shared.map((p) => {
          const manager = p.managers.length > 0;
          const boards = p.boards.filter((b) => manager || b.members.length > 0);
          return (
            <div key={p.id} className="mt-3">
              <Link href={`/taches/p/${p.id}`} className="block truncate px-2 pb-1 text-[12px] font-semibold uppercase tracking-wider text-muted hover:text-text">
                {p.name}
              </Link>
              {boards.map((b) => (
                <ChannelLink key={b.id} href={`/taches/b/${b.id}`}>
                  <span className="h-2.5 w-2.5 shrink-0 rounded-sm" style={{ background: projectBackground(p.background) }} aria-hidden="true" />
                  <span className="min-w-0 truncate">{b.name}</span>
                </ChannelLink>
              ))}
            </div>
          );
        })}
      </nav>
    </div>
  );
}

function PanelSkeleton() {
  return (
    <div className="space-y-3 p-4">
      <Skeleton className="h-6 w-24" />
      {[0, 1, 2, 3, 4, 5].map((i) => <Skeleton key={i} className="h-5 w-full" />)}
    </div>
  );
}

export default function TachesLayout({ children }: { children: React.ReactNode }) {
  return (
    <CollapsiblePanel
      id="taches"
      label="la liste des projets"
      panel={
        <Suspense fallback={<PanelSkeleton />}>
          <TasksPanel />
        </Suspense>
      }
    >
      {children}
    </CollapsiblePanel>
  );
}
