import Link from "next/link";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { getProjectAccess } from "@/lib/tasks";
import { createBoard, deleteProject, updateProject } from "@/lib/task-actions";
import { bgImageKey, GRADIENTS, projectBackground } from "@/lib/task-colors";
import { BackgroundUpload } from "@/components/client/tasks/background-upload";
import { PageSkeleton } from "@/components/ui";
import { ActionForm, ConfirmAction, SubmitButton } from "@/components/client/forms";
import { ProjectManagers } from "@/components/client/tasks/bits";

export const metadata = { title: "Paramètres du projet · Tâches" };

async function Settings({ params }: { params: PageProps<"/taches/p/[id]/parametres">["params"] }) {
  const { id } = await params;
  const user = await requireUser();
  const { project, manager } = await getProjectAccess(id, user);
  if (!manager) notFound();
  const [boards, people] = await Promise.all([
    db.taskBoard.findMany({ where: { projectId: id }, orderBy: { position: "asc" }, include: { _count: { select: { cards: true, members: true } } } }),
    project.ownerId ? Promise.resolve([]) : db.user.findMany({ where: { active: true }, orderBy: { name: "asc" }, select: { id: true, name: true, avatarColor: true } }),
  ]);
  const person = (u: { id: string; name: string; avatarColor: string }) => ({ id: u.id, name: u.name, color: u.avatarColor });

  return (
    <div className="min-h-0 flex-1 overflow-y-auto bg-paper">
      <div className="h-28 w-full" style={{ background: projectBackground(project.background, project.id) }} />
      <div className="mx-auto -mt-14 max-w-3xl space-y-5 p-4 sm:p-6">
        <div className="card p-5">
          <p className="text-xs uppercase tracking-wider text-muted">{project.ownerId ? "Projet personnel" : "Projet"}</p>
          <h1 className="font-display text-xl font-bold text-navy">{project.name}</h1>
          <ActionForm action={updateProject.bind(null, project.id)} className="mt-4 space-y-3">
            <div>
              <label className="label" htmlFor="p-name">Nom</label>
              <input id="p-name" name="name" required maxLength={120} defaultValue={project.name} className="input w-full" />
            </div>
            <div>
              <label className="label" htmlFor="p-desc">Description</label>
              <textarea id="p-desc" name="description" rows={3} maxLength={2000} defaultValue={project.description ?? ""} className="input w-full" />
            </div>
            <fieldset>
              <legend className="label">Fond</legend>
              <div className="grid grid-cols-5 gap-2 sm:grid-cols-7">
                {/* Image de fond (lot G) : gardée tant qu'on ne choisit pas un dégradé. */}
                {bgImageKey(project.background) && (
                  <label className="relative cursor-pointer" title="Image actuelle">
                    <input type="radio" name="background" value="__image__" defaultChecked className="peer sr-only" />
                    <span className="block h-10 rounded-md ring-offset-2 peer-checked:ring-2 peer-checked:ring-navy peer-focus-visible:ring-2 peer-focus-visible:ring-navy/50" style={{ background: projectBackground(project.background, project.id) }} />
                    <span className="sr-only">Image actuelle</span>
                  </label>
                )}
                {Object.keys(GRADIENTS).map((k) => (
                  <label key={k} className="relative cursor-pointer" title={k}>
                    <input type="radio" name="background" value={k} defaultChecked={project.background === k} className="peer sr-only" />
                    <span className="block h-10 rounded-md ring-offset-2 peer-checked:ring-2 peer-checked:ring-navy peer-focus-visible:ring-2 peer-focus-visible:ring-navy/50" style={{ background: GRADIENTS[k] }} />
                    <span className="sr-only">{k}</span>
                  </label>
                ))}
              </div>
              <BackgroundUpload projectId={project.id} />
            </fieldset>
            <SubmitButton pendingText="Enregistrement…">Enregistrer</SubmitButton>
          </ActionForm>
        </div>

        <div className="card p-5">
          <h2 className="mb-3 font-semibold text-navy">Tableaux</h2>
          <ul className="mb-3 divide-y divide-line">
            {boards.map((b) => (
              <li key={b.id} className="flex items-center gap-3 py-2 text-sm">
                <Link href={`/taches/b/${b.id}`} className="min-w-0 flex-1 truncate font-medium hover:text-navy">{b.name}</Link>
                <span className="text-xs text-muted">{b._count.cards} cartes{project.ownerId ? "" : ` · ${b._count.members} membres`}</span>
              </li>
            ))}
            {boards.length === 0 && <li className="py-2 text-sm text-muted">Aucun tableau.</li>}
          </ul>
          <ActionForm action={createBoard.bind(null, project.id)} className="flex gap-2">
            <label className="sr-only" htmlFor="nb">Nom du nouveau tableau</label>
            <input id="nb" name="name" required maxLength={120} placeholder="Nouveau tableau" className="input min-w-0 flex-1" />
            <SubmitButton pendingText="Création…">Créer</SubmitButton>
          </ActionForm>
        </div>

        {!project.ownerId && (
          <div className="card p-5">
            <h2 className="mb-1 font-semibold text-navy">Gestionnaires</h2>
            <p className="mb-3 text-sm text-muted">Ils voient tous les tableaux du projet, en créent, gèrent les membres et les paramètres.</p>
            <ProjectManagers projectId={project.id} managers={project.managers.map((m) => person(m.user))} people={people.map(person)} />
          </div>
        )}

        {!project.ownerId && (
          <div className="card border-red-200 p-5">
            <h2 className="mb-1 font-semibold text-red-800">Supprimer le projet</h2>
            <p className="mb-3 text-sm text-muted">Tous les tableaux, listes et cartes du projet sont supprimés définitivement.</p>
            <ConfirmAction action={deleteProject.bind(null, project.id)} confirmText={`Supprimer définitivement le projet « ${project.name} » et toutes ses cartes ?`}>
              Supprimer le projet
            </ConfirmAction>
          </div>
        )}
      </div>
    </div>
  );
}

export default function Page({ params }: PageProps<"/taches/p/[id]/parametres">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Settings params={params} />
    </Suspense>
  );
}
