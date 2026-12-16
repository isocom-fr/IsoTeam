import Link from "next/link";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { createChannel } from "@/lib/actions";
import { getTeamForUser, requireUser } from "@/lib/session";
import { PageSkeleton } from "@/components/ui";
import { IconBack } from "@/components/icons";
import { ActionForm, SubmitButton } from "@/components/client/forms";
import { ChannelVisibilityFields } from "@/components/client/private-channel";
import { db } from "@/lib/db";

async function NewChannel({ params }: { params: Promise<{ team: string }> }) {
  const { team: slug } = await params;
  const user = await requireUser();
  const { team, membership } = await getTeamForUser(slug, user.id);
  if (!membership) notFound();
  const people = await db.membership.findMany({ where: { teamId: team.id, user: { active: true } }, select: { user: { select: { id: true, name: true, title: true } } }, orderBy: { user: { name: "asc" } } });
  return (
    <div className="mx-auto w-full max-w-xl p-4 sm:p-8">
      <Link href={`/t/${team.slug}`} className="mb-4 inline-flex items-center gap-1 text-sm text-muted hover:text-text"><IconBack width={16} height={16} /> {team.name}</Link>
      <h1 className="font-display text-2xl font-bold text-navy">Nouveau canal</h1>
      <p className="mb-6 mt-1 text-sm text-muted">Un canal regroupe les échanges sur un même sujet. Standard : tous les membres de {team.name} y ont accès. Privé : seulement les personnes choisies.</p>
      <ActionForm action={createChannel.bind(null, team.id)} className="card space-y-5 p-5 sm:p-6">
        <div>
          <label className="label" htmlFor="name">Nom du canal</label>
          <input className="input" id="name" name="name" required maxLength={40} placeholder="ex. Flux commandes Pôle Badges" />
        </div>
        <div>
          <label className="label" htmlFor="description">Description <span className="font-normal text-muted">(facultatif)</span></label>
          <textarea className="input min-h-20" id="description" name="description" maxLength={200} placeholder="À quoi sert ce canal ?" />
        </div>
        <ChannelVisibilityFields canPrivate={membership.role === "OWNER"} people={people.map((p) => p.user)} meId={user.id} />
        <div className="flex justify-end gap-2">
          <Link href={`/t/${team.slug}`} className="btn btn-ghost">Annuler</Link>
          <SubmitButton pendingText="Création…">Créer le canal</SubmitButton>
        </div>
      </ActionForm>
    </div>
  );
}

export default function Page({ params }: PageProps<"/t/[team]/new-channel">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <NewChannel params={params} />
    </Suspense>
  );
}
