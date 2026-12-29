import { Suspense } from "react";
import { PhotoUpload } from "@/components/client/photo-upload";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { addMember, deleteTeam, leaveTeam, removeMember, setMemberRole, updateTeam } from "@/lib/actions";
import { getTeamForUser, requireUser } from "@/lib/session";
import { Avatar, PageSkeleton, TeamBadge } from "@/components/ui";
import { ActionForm, ConfirmAction, SubmitButton, SafeForm } from "@/components/client/forms";
import { TeamFields } from "@/components/team-fields";
import { MobileBack } from "@/components/team-bits";
import { LocalTime } from "@/components/client/misc";
import { MemberPicker } from "@/components/client/member-picker";

async function Settings({ params }: { params: Promise<{ team: string }> }) {
  const { team: slug } = await params;
  const user = await requireUser();
  const { team, membership } = await getTeamForUser(slug, user.id);
  if (!membership) notFound();
  const isOwner = membership.role === "OWNER";
  const [members, events, candidates] = await Promise.all([
    db.membership.findMany({
      where: { teamId: team.id },
      include: { user: true },
      orderBy: [{ role: "asc" }, { joinedAt: "asc" }],
    }),
    // Journal des membres (lot C3), 200 derniers événements.
    db.teamEvent.findMany({
      where: { teamId: team.id },
      orderBy: { createdAt: "desc" },
      take: 200,
      include: { actor: { select: { name: true } }, target: { select: { name: true } } },
    }),
    // « Ajouter un membre » : comptes actifs pas encore dans l'équipe (lot G).
    isOwner
      ? db.user.findMany({ where: { active: true, memberships: { none: { teamId: team.id } } }, orderBy: { name: "asc" }, select: { id: true, name: true, email: true, avatarColor: true } })
      : Promise.resolve([]),
  ]);
  // Suppression de l'équipe : le total compris dans tous ses canaux, y compris les canaux privés que ce propriétaire ne voit
  // pas (leur nombre seulement, jamais leur nom : audit du 28/12/2026).
  const [allChannels, allPosts, allFiles, planned] = isOwner
    ? await Promise.all([
        db.channel.count({ where: { teamId: team.id } }),
        db.message.count({ where: { channel: { teamId: team.id }, deletedAt: null } }),
        db.file.count({ where: { teamId: team.id } }),
        db.scheduledMessage.count({ where: { channel: { teamId: team.id }, sentAt: null } }),
      ])
    : [0, 0, 0, 0];
  const hidden = allChannels - team.channels.length;
  const lost = `${allChannels} canaux${hidden > 0 ? `, dont ${hidden} canal${hidden > 1 ? "aux" : ""} privé${hidden > 1 ? "s" : ""} que vous ne voyez pas` : ""}, ${allPosts} message(s), ${allFiles} fichier(s)${planned ? `, ${planned} publication(s) programmée(s)` : ""}`;
  const eventText = (e: (typeof events)[number]) => {
    const who = e.target?.name ?? "Une personne";
    const by = e.actor?.name ?? "Une personne";
    switch (e.kind) {
      case "added":
        return `${by} a ajouté ${who}`;
      case "removed":
        return `${by} a retiré ${who}`;
      case "left":
        return `${who} a quitté l’équipe`;
      case "joined":
        return `${who} a rejoint l’équipe`;
      case "owner":
        return `${by} a nommé ${who} propriétaire`;
      default:
        return `${by} a nommé ${who} membre`;
    }
  };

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

      <section id="membres" className="card scroll-mt-4 p-5 sm:p-6">
        <h2 className="font-display text-lg font-bold text-ink">Membres <span className="text-sm font-normal text-muted">({members.length})</span></h2>
        {isOwner && (
          <ActionForm action={addMember.bind(null, team.id)} className="mt-3" resetOnOk>
            <div className="flex flex-col gap-2 sm:flex-row">
              <label className="sr-only" htmlFor="email">Personne à ajouter (nom ou adresse e-mail)</label>
              <MemberPicker people={candidates.map((c) => ({ id: c.id, name: c.name, email: c.email, color: c.avatarColor }))} />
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
                  <SafeForm action={setMemberRole.bind(null, m.id, m.role === "OWNER" ? "MEMBER" : "OWNER")}>
                    <SubmitButton className="btn btn-ghost px-2 py-1 text-xs">{m.role === "OWNER" ? "Rendre membre" : "Rendre propriétaire"}</SubmitButton>
                  </SafeForm>
                  <ConfirmAction action={removeMember.bind(null, m.id)} confirmText={`Retirer ${m.user.name} de ${team.name} ?`} className="btn btn-ghost px-2 py-1 text-xs text-red-700">
                    Retirer
                  </ConfirmAction>
                </div>
              )}
            </li>
          ))}
        </ul>
      </section>

      <details id="historique" className="card p-5 sm:p-6">
        <summary className="cursor-pointer font-display text-lg font-bold text-ink">
          Historique <span className="text-sm font-normal text-muted">(ajouts, retraits, rôles)</span>
        </summary>
        {events.length === 0 ? (
          <p className="mt-3 text-sm text-muted">Aucun changement enregistré depuis la mise en place de l’historique (16 décembre 2026).</p>
        ) : (
          <ul className="mt-3 divide-y divide-line text-sm">
            {events.map((e) => (
              <li key={e.id} className="flex flex-wrap items-baseline justify-between gap-x-3 py-2">
                <span>{eventText(e)}</span>
                <span className="text-xs text-muted"><LocalTime iso={e.createdAt.toISOString()} mode="datetime" /></span>
              </li>
            ))}
          </ul>
        )}
      </details>

      <section className="card flex flex-wrap items-center justify-between gap-3 p-5 sm:p-6">
        <div>
          <h2 className="font-semibold">Quitter {team.name}</h2>
          <p className="text-sm text-muted">{team.visibility === "PUBLIC" ? "Vous pourrez la rejoindre à nouveau à tout moment. Vos réglages de canaux et vos rappels en attente dans cette équipe sont effacés." : "Un propriétaire devra vous ajouter à nouveau. Vos éléments enregistrés, réglages de canaux et rappels de cette équipe sont effacés."}</p>
        </div>
        <ConfirmAction action={leaveTeam.bind(null, team.id)} confirmText={`Quitter ${team.name} ?`} className="btn btn-outline">Quitter l’équipe</ConfirmAction>
      </section>

      {isOwner && (
        <section className="card flex flex-wrap items-center justify-between gap-3 border-red-200 p-5 sm:p-6">
          <div>
            <h2 className="font-semibold text-red-800">Supprimer l’équipe</h2>
            <p className="text-sm text-muted">Efface pour tout le monde : {lost}. Action définitive.</p>
          </div>
          <ConfirmAction action={deleteTeam.bind(null, team.id)} confirmText={`Supprimer définitivement ${team.name} ? Vous effacez : ${lost}. Personne ne pourra les retrouver.`}>Supprimer l’équipe</ConfirmAction>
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
