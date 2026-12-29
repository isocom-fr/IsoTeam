import { Suspense } from "react";
import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/session";
import { adminDeleteLink, adminMoveLink, adminSaveLink } from "@/lib/admin-actions";
import { ActionForm, ConfirmAction, SubmitButton, SafeForm } from "@/components/client/forms";
import { LinkFields } from "@/components/client/link-editor";
import { PageSkeleton } from "@/components/ui";

async function Links() {
  await requireAdmin();
  const links = await db.appLink.findMany({ orderBy: [{ position: "asc" }, { createdAt: "asc" }] });
  return (
    <div className="mx-auto max-w-4xl space-y-4 p-4 sm:p-8">
      <p className="text-sm text-muted">
        Raccourcis vers vos autres outils, affichés sous les icônes principales de la barre latérale (et dans le menu du compte sur mobile). Ils s’ouvrent dans un nouvel onglet, pour tous les utilisateurs.
      </p>
      {links.map((l, i) => (
        <section key={l.id} className={`card p-4 ${l.enabled ? "" : "opacity-70"}`} aria-label={`Raccourci ${l.label}`}>
          <ActionForm action={adminSaveLink.bind(null, l.id)} className="space-y-3">
            <LinkFields id={l.id} defaults={l} />
            <div className="flex flex-wrap items-center justify-end gap-2">
              {!l.enabled && <span className="mr-auto rounded-full bg-paper px-2 py-0.5 text-xs text-muted">Masqué</span>}
              <SubmitButton pendingText="…">Enregistrer</SubmitButton>
            </div>
          </ActionForm>
          <div className="mt-2 flex flex-wrap items-center justify-end gap-1 border-t border-line pt-2">
            <SafeForm action={adminMoveLink.bind(null, l.id, "up")}><SubmitButton className="btn btn-ghost px-2 py-1 text-xs" >↑ Monter</SubmitButton></SafeForm>
            <SafeForm action={adminMoveLink.bind(null, l.id, "down")}><SubmitButton className="btn btn-ghost px-2 py-1 text-xs">↓ Descendre</SubmitButton></SafeForm>
            <ConfirmAction action={adminDeleteLink.bind(null, l.id)} confirmText={`Supprimer le raccourci « ${l.label} » ?`} className="btn btn-ghost px-2 py-1 text-xs text-red-700">Supprimer</ConfirmAction>
            <span className="sr-only">Position {i + 1} sur {links.length}</span>
          </div>
        </section>
      ))}
      <section className="card p-4">
        <h2 className="mb-3 font-semibold">Ajouter un raccourci</h2>
        <ActionForm action={adminSaveLink.bind(null, null)} className="space-y-3" resetOnOk>
          <LinkFields id="nouveau" />
          <div className="flex justify-end"><SubmitButton pendingText="Ajout…">Ajouter</SubmitButton></div>
        </ActionForm>
      </section>
    </div>
  );
}

export default function Page() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Links />
    </Suspense>
  );
}
