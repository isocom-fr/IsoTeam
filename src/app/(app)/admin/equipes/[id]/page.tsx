import Link from "next/link";
import { PhotoUpload } from "@/components/client/photo-upload";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/session";
import { adminSetTeamRole, adminSetTeamVisibility } from "@/lib/admin-actions";
import { AddTeamMembersForm, RoleSelect } from "@/components/client/admin";
import { ConfirmAction } from "@/components/client/forms";
import { Avatar, PageSkeleton, TeamBadge } from "@/components/ui";

async function TeamAdmin({ params }: { params: PageProps<"/admin/equipes/[id]">["params"] }) {
  await requireAdmin();
  const { id } = await params;
  const team = await db.team.findUnique({
    where: { id },
    include: { memberships: { include: { user: { select: { id: true, name: true, email: true, avatarColor: true, active: true } } }, orderBy: [{ role: "asc" }, { user: { name: "asc" } }] } },
  });
  if (!team) notFound();
  const memberIds = new Set(team.memberships.map((m) => m.userId));
  const others = await db.user.findMany({ where: { active: true, id: { notIn: [...memberIds] } }, orderBy: { name: "asc" }, select: { id: true, name: true, avatarColor: true, title: true } });
  const people = others.map((u) => ({ id: u.id, name: u.name, color: u.avatarColor, title: u.title }));
  const priv = team.visibility === "PRIVATE";
  const open = { teamId: id, visibility: { not: "private" } };
  const [posts, fileCount] = priv ? await Promise.all([db.message.count({ where: { channel: open, deletedAt: null } }), db.file.count({ where: { channel: open } })]) : [0, 0];

  return (
    <div className="mx-auto max-w-3xl space-y-5 p-4 sm:p-8">
      <Link href="/admin/equipes" className="text-sm text-navy hover:underline">‹ Équipes</Link>
      <div className="flex flex-wrap items-center gap-3">
        <TeamBadge id={team.id} name={team.name} color={team.color} size={44} />
        <div className="min-w-0 flex-1">
          <h2 className="truncate font-display text-lg font-bold">{team.name}</h2>
          <p className="text-sm text-muted">{priv ? "Privée : visible uniquement par ses membres" : "Publique : tout utilisateur peut la voir et la rejoindre"}</p>
        </div>
        <Link href={`/t/${team.slug}`} className="btn btn-ghost text-navy">Ouvrir l’équipe</Link>
      </div>

      <section className="card p-5">
        <h3 className="mb-3 font-semibold">Image de l’équipe</h3>
        <PhotoUpload kind="t" id={team.id} label="Changer l’image" preview={<TeamBadge id={team.id} name={team.name} color={team.color} size={64} />} />
      </section>

      <section className="card flex flex-wrap items-center justify-between gap-3 p-5">
        <div>
          <h3 className="font-semibold">Visibilité</h3>
          <p className="text-sm text-muted">{priv ? "Rendre publique permet à tous de la trouver, de la rejoindre, et de lire tout son historique sans la rejoindre." : "Rendre privée la masque aux non-membres."}</p>
        </div>
        <ConfirmAction
          action={adminSetTeamVisibility.bind(null, team.id, priv ? "PUBLIC" : "PRIVATE")}
          confirmText={priv ? `Rendre ${team.name} publique ? Tout son historique (${posts} message${posts > 1 ? "s" : ""}, ${fileCount} fichier${fileCount > 1 ? "s" : ""}) devient aussitôt lisible par tout le monde. Ses canaux privés le restent.` : `Rendre ${team.name} privée ? Les personnes qui n’en sont pas membres ne la verront plus.`}
          className="btn btn-outline"
        >
          {priv ? "Rendre publique" : "Rendre privée"}
        </ConfirmAction>
      </section>

      <section className="card space-y-3 p-5">
        <h3 className="font-semibold">Ajouter des personnes</h3>
        <AddTeamMembersForm teamId={team.id} people={people} />
      </section>

      <section className="card p-5">
        <h3 className="font-semibold">Membres ({team.memberships.length})</h3>
        <ul className="mt-2 divide-y divide-line">
          {team.memberships.map((m) => (
            <li key={m.id} className="flex flex-wrap items-center gap-3 py-2.5">
              <Avatar id={m.user.id} name={m.user.name} color={m.user.avatarColor} size={32} />
              <div className="min-w-0 flex-1">
                <Link href={`/admin/utilisateurs/${m.userId}`} className="block truncate text-sm font-semibold hover:underline">{m.user.name}{!m.user.active && <span className="font-normal text-muted"> (désactivé)</span>}</Link>
                <p className="truncate text-xs text-muted">{m.user.email}</p>
              </div>
              <RoleSelect action={adminSetTeamRole.bind(null, m.id)} value={m.role} label={`Rôle de ${m.user.name}`} />
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

export default function Page(props: PageProps<"/admin/equipes/[id]">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <TeamAdmin params={props.params} />
    </Suspense>
  );
}
