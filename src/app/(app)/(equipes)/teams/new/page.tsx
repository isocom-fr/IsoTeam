import Link from "next/link";
import { Suspense } from "react";
import { requireAdmin } from "@/lib/session";
import { PageSkeleton } from "@/components/ui";
import { createTeam } from "@/lib/actions";
import { ActionForm, SubmitButton } from "@/components/client/forms";
import { IconBack } from "@/components/icons";
import { TeamFields } from "@/components/team-fields";

export const metadata = { title: "Nouvelle équipe" };

async function NewTeam() {
  await requireAdmin();
  return (
    <div className="mx-auto w-full max-w-xl p-4 sm:p-8">
      <Link href="/teams" className="mb-4 inline-flex items-center gap-1 text-sm text-muted hover:text-text"><IconBack width={16} height={16} /> Équipes</Link>
      <h1 className="font-display text-2xl font-bold text-ink">Créer une équipe</h1>
      <p className="mb-6 mt-1 text-sm text-muted">Vous en serez propriétaire. Un canal Général est créé automatiquement.</p>
      <ActionForm action={createTeam} className="card space-y-5 p-5 sm:p-6">
        <TeamFields />
        <div className="flex justify-end gap-2">
          <Link href="/teams" className="btn btn-ghost">Annuler</Link>
          <SubmitButton pendingText="Création…">Créer l’équipe</SubmitButton>
        </div>
      </ActionForm>
    </div>
  );
}

export default function NewTeamPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <NewTeam />
    </Suspense>
  );
}
