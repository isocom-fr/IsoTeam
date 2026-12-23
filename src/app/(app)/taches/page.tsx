import Link from "next/link";
import { Suspense } from "react";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { ensurePersonalProject, visibleProjectsWhere } from "@/lib/tasks";
import { createProject } from "@/lib/task-actions";
import { projectBackground } from "@/lib/task-colors";
import { PageSkeleton } from "@/components/ui";
import { ActionForm, SubmitButton } from "@/components/client/forms";
import { FavoriteStar } from "@/components/client/tasks/bits";

export const metadata = { title: "Tâches" };

type Tile = { id: string; name: string; background: string | null; ownerId: string | null; href: string; favorite: boolean };

function ProjectTile({ p, small = false }: { p: Tile; small?: boolean }) {
  return (
    <div className="group relative">
      <Link
        href={p.href}
        className={`flex items-end overflow-hidden rounded-lg p-4 text-white shadow-sm transition hover:brightness-110 ${small ? "h-20" : "h-32 sm:h-36"}`}
        style={{ background: projectBackground(p.background, p.id) }}
      >
        <span className={`font-display font-bold drop-shadow ${small ? "text-sm" : "text-lg"}`}>
          {p.name}
          {p.ownerId && <span className="ml-1 font-normal opacity-80">(personnel)</span>}
        </span>
      </Link>
      <div className="absolute right-2 top-2">
        <FavoriteStar projectId={p.id} on={p.favorite} />
      </div>
    </div>
  );
}

async function Gallery({ searchParams }: { searchParams: PageProps<"/taches">["searchParams"] }) {
  const sp = await searchParams;
  const user = await requireUser();
  await ensurePersonalProject(user);
  const q = typeof sp.q === "string" ? sp.q.trim().slice(0, 100) : "";
  const [projects, links] = await Promise.all([
    db.taskProject.findMany({
    where: { AND: [visibleProjectsWhere(user.id), q ? { name: { contains: q, mode: "insensitive" } } : {}] },
    orderBy: { name: "asc" },
    include: {
      favorites: { where: { userId: user.id }, select: { userId: true } },
      managers: { where: { userId: user.id }, select: { userId: true } },
      boards: { orderBy: { position: "asc" }, select: { id: true, members: { where: { userId: user.id }, select: { userId: true } } } },
    },
    }),
    db.appLink.findMany({ where: { enabled: true }, select: { label: true, url: true } }),
  ]);
  // Ancien outil (Planka) : accessible depuis ici tant que le raccourci « Tâches » existe (masqué de la barre latérale) ; à supprimer après l'import.
  const planka = links.find((l) => l.label.normalize("NFD").replace(/\p{M}/gu, "").trim().toLowerCase() === "taches");
  const tiles: Tile[] = projects.map((p) => {
    const first = p.boards.find((b) => p.managers.length > 0 || b.members.length > 0);
    return {
      id: p.id,
      name: p.name,
      background: p.background,
      ownerId: p.ownerId,
      href: first ? `/taches/b/${first.id}` : `/taches/p/${p.id}`,
      favorite: p.favorites.length > 0,
    };
  });
  // Projet personnel en premier, puis ordre alphabétique.
  tiles.sort((a, b) => Number(Boolean(b.ownerId)) - Number(Boolean(a.ownerId)));
  const favorites = tiles.filter((t) => t.favorite);
  const creating = sp.nouveau === "1";

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex shrink-0 flex-wrap items-center gap-3 border-b border-line bg-white px-4 py-3 sm:px-6">
        <h1 className="font-display text-lg font-bold text-navy">Tous les projets</h1>
        <form className="ml-auto flex min-w-0 flex-1 justify-end sm:flex-none" role="search">
          <label className="sr-only" htmlFor="pq">Rechercher un projet</label>
          <input id="pq" name="q" defaultValue={q} placeholder="Rechercher un projet…" className="input w-full sm:w-64" />
        </form>
        <Link href="/taches?nouveau=1" className="btn btn-primary">+ Créer un projet</Link>
        {planka && (
          <a href={planka.url} target="_blank" rel="noopener noreferrer" className="w-full text-right text-xs text-muted hover:text-navy hover:underline">
            Ancien outil de tâches (en attendant l’import) ↗
          </a>
        )}
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto bg-paper p-4 sm:p-6">
        {creating && (
          <div className="card mb-6 max-w-lg p-4">
            <h2 className="mb-2 font-semibold text-navy">Nouveau projet</h2>
            <ActionForm action={createProject} className="flex flex-wrap items-start gap-2">
              <label className="sr-only" htmlFor="np-name">Nom du projet</label>
              <input id="np-name" name="name" required maxLength={120} autoFocus placeholder="Nom du projet" className="input min-w-0 flex-1" />
              <SubmitButton pendingText="Création…">Créer</SubmitButton>
              <Link href="/taches" className="btn btn-ghost">Annuler</Link>
            </ActionForm>
            <p className="mt-2 text-xs text-muted">Vous en serez gestionnaire. Un premier tableau avec les listes À faire, En cours et Terminé est créé.</p>
          </div>
        )}
        {favorites.length > 0 && !q && (
          <section className="mb-6">
            <h2 className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted">Favoris</h2>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
              {favorites.map((p) => <ProjectTile key={p.id} p={p} small />)}
            </div>
          </section>
        )}
        <section>
          <h2 className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted">{q ? `Résultats pour « ${q} »` : "Tous les projets"}</h2>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {tiles.map((p) => <ProjectTile key={p.id} p={p} />)}
            {!q && (
              <Link href="/taches?nouveau=1" className="flex h-32 items-center justify-center rounded-lg border-2 border-dashed border-line text-muted hover:border-navy/40 hover:text-navy sm:h-36">
                + Créer un projet
              </Link>
            )}
          </div>
          {q && tiles.length === 0 && <p className="text-sm text-muted">Aucun projet ne correspond.</p>}
        </section>
      </div>
    </div>
  );
}

export default function TasksPage(props: PageProps<"/taches">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Gallery searchParams={props.searchParams} />
    </Suspense>
  );
}
