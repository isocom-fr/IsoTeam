import Link from "next/link";
import { Suspense } from "react";
import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/session";
import { googleEnabled } from "@/auth";
import { adminCreateUser } from "@/lib/admin-actions";
import { ActionForm, SubmitButton } from "@/components/client/forms";
import { PasswordField } from "@/components/client/admin";
import { TeamAccessFields } from "@/components/team-access";
import { PageSkeleton } from "@/components/ui";

async function NewUser() {
  await requireAdmin();
  const teams = await db.team.findMany({ orderBy: { name: "asc" } });
  return (
    <div className="mx-auto max-w-3xl p-4 sm:p-8">
      <Link href="/admin" className="text-sm text-navy hover:underline">‹ Utilisateurs</Link>
      <h2 className="mb-4 mt-1 font-display text-lg font-bold">Créer un utilisateur</h2>
      <ActionForm action={adminCreateUser} className="space-y-5">
        <section className="card space-y-4 p-5">
          <div className="grid gap-4 sm:grid-cols-2">
            <div><label className="label" htmlFor="name">Prénom</label><input className="input" id="name" name="name" placeholder="ex. Alexandre" autoComplete="given-name" required /></div>
            <div><label className="label" htmlFor="email">Adresse e-mail</label><input className="input" id="email" name="email" type="email" required /></div>
            <div><label className="label" htmlFor="title">Fonction</label><input className="input" id="title" name="title" placeholder="ex. Opérateur PAO" /></div>
            <div>
              <label className="label" htmlFor="role">Rôle</label>
              <select className="input" id="role" name="role" defaultValue="USER">
                <option value="USER">Utilisateur</option>
                <option value="ADMIN">Administrateur</option>
              </select>
            </div>
          </div>
          <div>
            <label className="label" htmlFor="password">Mot de passe provisoire{googleEnabled && " (facultatif)"}</label>
            <PasswordField required={!googleEnabled} />
            <p className="mt-1 text-xs text-muted">
              {googleEnabled
                ? "Laissez vide si la personne se connecte uniquement avec Google Workspace (même adresse e-mail). Sinon, transmettez-lui ce mot de passe."
                : "À transmettre à la personne, qui pourra le changer dans « Mon compte »."}
            </p>
          </div>
        </section>
        <section className="card space-y-3 p-5">
          <h3 className="font-semibold">Accès aux équipes</h3>
          <TeamAccessFields teams={teams} />
        </section>
        <div className="flex justify-end"><SubmitButton pendingText="Création…">Créer l’utilisateur</SubmitButton></div>
      </ActionForm>
    </div>
  );
}

export default function Page() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <NewUser />
    </Suspense>
  );
}
