import { Suspense } from "react";
import { requireUser } from "@/lib/session";
import { db } from "@/lib/db";
import { EmptyState, PageSkeleton } from "@/components/ui";

export const metadata = { title: "Tâches" };

/** Provisoire, jusqu'au portage de Planka dans IsoTeams : renvoie vers le Planka actuel (raccourci « Tâches » de la barre latérale). */
async function Tasks() {
  await requireUser();
  const links = await db.appLink.findMany({ where: { enabled: true }, select: { label: true, url: true } });
  const planka = links.find((l) => l.label.normalize("NFD").replace(/\p{M}/gu, "").trim().toLowerCase() === "taches");
  return (
    <div className="mx-auto w-full max-w-2xl p-4 sm:p-8">
      <h1 className="mb-4 font-display text-xl font-bold text-navy">Tâches</h1>
      <EmptyState
        title="Les tâches arrivent dans IsoTeams"
        action={
          planka ? (
            <a href={planka.url} target="_blank" rel="noopener noreferrer" className="btn btn-primary">
              Ouvrir le tableau de tâches actuel ↗
            </a>
          ) : undefined
        }
      >
        Le module Tâches est en cours d’intégration. En attendant, vos tableaux restent accessibles dans l’outil actuel.
      </EmptyState>
    </div>
  );
}

export default function TasksPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Tasks />
    </Suspense>
  );
}
