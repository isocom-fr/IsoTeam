import { Suspense } from "react";
import { PhotoUpload } from "@/components/client/photo-upload";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { addMember, deleteTeam, leaveTeam, removeMember, setMemberRole, updateTeam } from "@/lib/actions";
import { getTeamForUser, requireUser } from "@/lib/session";
import { Avatar, PageSkeleton, TeamBadge } from "@/components/ui";
import { ActionForm, ConfirmAction, SubmitButton } from "@/components/client/forms";
import { TeamFields } from "@/components/team-fields";
import { MobileBack } from "@/components/team-bits";

async function Settings({ params }: { params: Promise<{ team: string }> }) {
  const { team: slug } = await params;
  const user = await requireUser();
  const { team, membership } = await getTeamForUser(slug, user.id);
  if (!membership) notFound();
  const isOwner = membership.role === "OWNER";
  const members = await db.membership.findMany({
    where: { teamId: team.id },
    include: { user: true },
    orderBy: [{ role: "asc" }, { joinedAt: "asc" }],
  });

  return (
    <div className="mx-auto w-full max-w-3xl space-y-6 p-4 sm:p-8">
      <div className="flex items-center gap-1">
        <MobileBack href={`/t/${team.slug}`} label={team.name} />
        <h1 className="font-display text-xl font-bold text-navy sm:text-2xl">{isOwner ? "Gérer l’équipe" : "Membres"}</h1>
      </div>

      {isOwner && (
        <ActionForm action={updateTeam.bind(null, team.id)} className="card space-y-5 p-5 sm:p-6">
          <h2 className="font-display text-lg font-bold text-ink">Informations de l’équipe</h2>
          <div>
            <p className="label">Image de l’équipe</p>
            <PhotoUpload kind="t" id={team.id} label="Changer l’image" preview={<TeamBadge id={team.id} name={team.name} color={team.color} size={64} />} />
          </div>
          <TeamFields defaults={team} />
          <div className="flex justify-end"><SubmitButton pendingText="Enregistrement…">Enregistrer</SubmitButton></div>
        </ActionForm>
      )}

      <section className="card p-5 sm:p-6">
        <h2 className="font-display text-lg font-bold text-ink">Membres <span className="text-sm font-normal text-muted">({members.length})</span></h2>
        {isOwner && (
          <ActionForm action={addMember.bind(null, team.id)} className="mt-3" resetOnOk>
            <div className="flex flex-col gap-2 sm:flex-row">
              <label className="sr-only" htmlFor="email">Adresse e-mail de la personne à ajouter</label>
              <input className="input" id="email" name="email" type="email" required placeholder="Ajouter quelqu’un avec son adresse e-mail IsoTeams" />
              <SubmitButton pendingText="Ajout…">Ajouter</SubmitButton>
            </div>
          </ActionForm>
        )}
        <ul className="mt-4 divide-y divide-line">
          {members.map((m) => (
            <li key={m.id} className="flex flex-wrap items-center gap-3 py-3">
              <Avatar id={m.user.id} name={m.user.name} color={m.user.avatarColor} size={36} />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold">{m.user.name}{m.userId === user.id && <span className="font-normal text-muted"> (vous)</span>}</p>
                <p className="truncate text-xs text-muted">{m.user.title ? `${m.user.title} · ` : ""}{m.user.email}</p>
              </div>
              {m.role === "OWNER" ? (
                <span className="rounded-full bg-ember-soft px-2 py-0.5 text-xs font-semibold text-ember">Propriétaire</span>
              ) : (
                <span className="rounded-full bg-paper px-2 py-0.5 text-xs font-medium text-muted">Membre</span>
              )}
              {isOwner && m.userId !== user.id && (
                <div className="flex gap-1">
                  <form action={setMemberRole.bind(null, m.id, m.role === "OWNER" ? "MEMBER" : "OWNER")}>
                    <SubmitButton className="btn btn-ghost px-2 py-1 text-xs">{m.role === "OWNER" ? "Rendre membre" : "Rendre propriétaire"}</SubmitButton>
                  </form>
                  <ConfirmAction action={removeMember.bind(null, m.id)} confirmText={`Retirer ${m.user.name} de ${team.name} ?`} className="btn btn-ghost px-2 py-1 text-xs text-red-700">
                    Retirer
                  </ConfirmAction>
                </div>
              )}
            </li>
          ))}
        </ul>
      </section>

      <section className="card flex flex-wrap items-center justify-between gap-3 p-5 sm:p-6">
        <div>
          <h2 className="font-semibold">Quitter {team.name}</h2>
          <p className="text-sm text-muted">{team.visibility === "PUBLIC" ? "Vous pourrez la rejoindre à nouveau à tout moment." : "Un propriétaire devra vous ajouter à nouveau."}</p>
        </div>
        <ConfirmAction action={leaveTeam.bind(null, team.id)} confirmText={`Quitter ${team.name} ?`} className="btn btn-outline">Quitter l’équipe</ConfirmAction>
      </section>

      {isOwner && (
        <section className="card flex flex-wrap items-center justify-between gap-3 border-red-200 p-5 sm:p-6">
          <div>
            <h2 className="font-semibold text-red-800">Supprimer l’équipe</h2>
            <p className="text-sm text-muted">Supprime tous les canaux, publications et fichiers. Action définitive.</p>
          </div>
          <ConfirmAction action={deleteTeam.bind(null, team.id)} confirmText={`Supprimer ${team.name} et tout son contenu ?`}>Supprimer l’équipe</ConfirmAction>
        </section>
      )}
    </div>
  );
}

export default function Page({ params }: PageProps<"/t/[team]/settings">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Settings params={params} />
    </Suspense>
  );
}
