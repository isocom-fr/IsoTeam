import Link from "next/link";
import { PhotoUpload } from "@/components/client/photo-upload";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/session";
import { adminDeleteUser, adminResetPassword, adminSetActive, adminSetUserAccess, adminUpdateUser } from "@/lib/admin-actions";
import { ActionForm, ConfirmAction, SubmitButton } from "@/components/client/forms";
import { DeleteUserForm, PasswordField } from "@/components/client/admin";
import { TeamAccessFields } from "@/components/team-access";
import { Avatar, PageSkeleton } from "@/components/ui";

async function EditUser({ params, searchParams }: PageProps<"/admin/utilisateurs/[id]">) {
  const admin = await requireAdmin();
  const { id } = await params;
  const sp = await searchParams;
  const [u, teams, others] = await Promise.all([
    db.user.findUnique({ where: { id }, include: { memberships: true } }),
    db.team.findMany({ orderBy: { name: "asc" } }),
    db.user.findMany({ where: { active: true, id: { not: id } }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
  ]);
  if (!u) notFound();
  const current = Object.fromEntries(u.memberships.map((m) => [m.teamId, m.role]));
  const self = u.id === admin.id;

  return (
    <div className="mx-auto max-w-3xl space-y-5 p-4 sm:p-8">
      <Link href="/admin" className="text-sm text-navy hover:underline">‹ Utilisateurs</Link>
      {sp.cree && <p role="status" className="rounded-md bg-brand-soft px-3 py-2 text-sm text-brand">Compte créé. Pensez à transmettre le mot de passe provisoire.</p>}
      <div className="flex items-center gap-3">
        <Avatar id={u.id} name={u.name} color={u.avatarColor} size={48} />
        <div className="min-w-0">
          <h2 className="truncate font-display text-lg font-bold">{u.name}</h2>
          <p className="truncate text-sm text-muted">{u.deletedAt ? "Compte supprimé" : <>{u.email}{!u.active && " · désactivé"}</>}</p>
        </div>
      </div>
      {u.deletedAt && (
        <p role="status" className="rounded-md bg-paper px-3 py-2 text-sm text-muted">
          Compte supprimé le {u.deletedAt.toLocaleDateString("fr-FR", { timeZone: "Europe/Paris" })}. Ses messages et fichiers restent visibles ; il ne peut plus se connecter ni être réactivé.
        </p>
      )}
      {!u.deletedAt && <>
      <section className="card p-5">
        <h3 className="mb-3 font-semibold">Photo de profil</h3>
        <PhotoUpload kind="u" id={u.id} label="Changer la photo" preview={<Avatar id={u.id} name={u.name} color={u.avatarColor} size={64} />} />
      </section>

      <ActionForm action={adminUpdateUser.bind(null, u.id)} className="card space-y-4 p-5">
        <h3 className="font-semibold">Profil</h3>
        <div className="grid gap-4 sm:grid-cols-2">
          <div><label className="label" htmlFor="name">Prénom</label><input className="input" id="name" name="name" defaultValue={u.name} autoComplete="given-name" required /></div>
          <div><label className="label" htmlFor="email">Adresse e-mail</label><input className="input" id="email" name="email" type="email" defaultValue={u.email} required /></div>
          <div><label className="label" htmlFor="title">Fonction</label><input className="input" id="title" name="title" defaultValue={u.title ?? ""} /></div>
          <div><label className="label" htmlFor="department">Service</label><input className="input" id="department" name="department" maxLength={60} defaultValue={u.department ?? ""} placeholder="ex. Production" /></div>
          <div><label className="label" htmlFor="phoneExt">Ligne directe</label><input className="input" id="phoneExt" name="phoneExt" inputMode="tel" maxLength={25} defaultValue={u.phoneExt ?? ""} placeholder="ex. 02 51 72 08 65" /></div>
          <div>
            <label className="label" htmlFor="managerId">Responsable</label>
            <select className="input" id="managerId" name="managerId" defaultValue={u.managerId ?? ""}>
              <option value="">Aucun</option>
              {others.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
            </select>
          </div>
          <div>
            <label className="label" htmlFor="role">Rôle</label>
            <select className="input" id="role" name="role" defaultValue={u.role}>
              <option value="USER">Utilisateur</option>
              <option value="ADMIN">Administrateur</option>
            </select>
          </div>
        </div>
        <div className="flex justify-end"><SubmitButton pendingText="Enregistrement…">Enregistrer</SubmitButton></div>
      </ActionForm>

      <ActionForm action={adminSetUserAccess.bind(null, u.id)} className="card space-y-3 p-5">
        <h3 className="font-semibold">Accès aux équipes</h3>
        <p className="text-sm text-muted">Membre : lit et publie. Propriétaire : gère aussi les membres, les canaux et peut supprimer l’équipe.</p>
        <TeamAccessFields teams={teams} current={current} />
        <div className="flex justify-end"><SubmitButton pendingText="Enregistrement…">Enregistrer les accès</SubmitButton></div>
      </ActionForm>
      </>}

      {/* Compte supprimé : plus de mot de passe à définir (audit du 23/12/2026). */}
      {!u.deletedAt && (
        <ActionForm action={adminResetPassword.bind(null, u.id)} className="card space-y-3 p-5" resetOnOk>
          <h3 className="font-semibold">Réinitialiser le mot de passe</h3>
          <label className="sr-only" htmlFor="password">Nouveau mot de passe</label>
          <PasswordField />
          <div className="flex justify-end"><SubmitButton className="btn btn-outline" pendingText="…">Définir ce mot de passe</SubmitButton></div>
        </ActionForm>
      )}

      {!self && !u.deletedAt && (
        <section className="card flex flex-wrap items-center justify-between gap-3 p-5">
          <div>
            <h3 className="font-semibold">{u.active ? "Désactiver le compte" : "Réactiver le compte"}</h3>
            <p className="text-sm text-muted">{u.active ? "La personne ne pourra plus se connecter. Ses messages et fichiers restent visibles." : "La personne pourra de nouveau se connecter."}</p>
          </div>
          <ConfirmAction
            action={adminSetActive.bind(null, u.id, !u.active)}
            confirmText={u.active ? `Désactiver le compte de ${u.name} ?` : `Réactiver le compte de ${u.name} ?`}
            className={u.active ? "btn btn-danger" : "btn btn-primary"}
          >
            {u.active ? "Désactiver" : "Réactiver"}
          </ConfirmAction>
        </section>
      )}

      {!self && !u.deletedAt && (
        <section className="card space-y-3 border-red-200 p-5">
          <div>
            <h3 className="font-semibold text-red-800">Supprimer le compte</h3>
            <p className="text-sm text-muted">
              La personne ne pourra plus se connecter et n’apparaîtra plus dans IsoTeams (listes, équipes, mentions). Ses messages et fichiers restent visibles avec son nom.
              Elle perd ses accès aux équipes, canaux privés, tableaux et cartes. Son adresse e-mail est libérée. Action définitive.
            </p>
          </div>
          <DeleteUserForm name={u.name} action={adminDeleteUser.bind(null, u.id)} />
        </section>
      )}
    </div>
  );
}

export default function Page(props: PageProps<"/admin/utilisateurs/[id]">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <EditUser {...props} />
    </Suspense>
  );
}
