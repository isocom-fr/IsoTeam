import Link from "next/link";
import { Suspense } from "react";
import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/session";
import { getTelephony } from "@/lib/telephony";
import { adminSetTelephony } from "@/lib/admin-actions";
import { ActionForm, SubmitButton } from "@/components/client/forms";
import { PageSkeleton } from "@/components/ui";

export const metadata = { title: "Téléphonie · Administration" };

async function Telephonie() {
  await requireAdmin();
  const [t, people] = await Promise.all([
    getTelephony(),
    db.user.findMany({ where: { active: true }, orderBy: { name: "asc" }, select: { id: true, name: true, phoneExt: true } }),
  ]);
  const missing = people.filter((p) => !p.phoneExt);
  return (
    <div className="mx-auto max-w-3xl space-y-5 p-4 sm:p-8">
      <section className="card space-y-4 p-5">
        <div>
          <h3 className="font-semibold">Appels 3CX</h3>
          <p className="text-sm text-muted">
            Activé : une icône téléphone apparaît à côté de chaque collègue qui a un poste (« Mon équipe », carte de profil). Le clic ouvre le lien d’appel ci-dessous avec son numéro de poste.
            Désactivé : les icônes disparaissent partout, les postes restent enregistrés.
          </p>
        </div>
        <ActionForm action={adminSetTelephony} className="space-y-3">
          <label className="flex items-center gap-2 text-sm font-semibold">
            <input type="checkbox" name="enabled" defaultChecked={t.enabled} /> Activer les appels
          </label>
          <div>
            <label className="label" htmlFor="template">Lien d’appel</label>
            <input id="template" name="template" className="input font-mono text-[13px]" defaultValue={t.template} required maxLength={300} />
            <p className="mt-1 text-xs text-muted">
              {"{numero}"} est remplacé par le poste. <b>tel:{"{numero}"}</b> ouvre l’application de téléphonie par défaut de l’ordinateur ou du téléphone (l’application 3CX si elle est installée et choisie pour les appels).
              Client web 3CX d’Isocom : <span className="font-mono">https://3cx-isocom.intuidis.com:5001/webclient/#/call?phone={"{numero}"}</span> (le numéro s’affiche dans 3CX, la personne valide par « Appeler »).
              Avec l’extension 3CX Click2Call pour Chrome ou Edge, ou l’application 3CX pour Windows, <b>tel:{"{numero}"}</b> lance l’appel directement.
            </p>
          </div>
          <div className="flex justify-end">
            <SubmitButton className="btn btn-primary" pendingText="Enregistrement…">Enregistrer</SubmitButton>
          </div>
        </ActionForm>
      </section>
      <section className="card space-y-2 p-5">
        <h3 className="font-semibold">Postes</h3>
        <p className="text-sm text-muted">Le poste de chacun se saisit dans sa fiche (Administration › Utilisateurs).</p>
        {missing.length > 0 ? (
          <p className="text-sm">
            Sans poste : {missing.map((p, i) => <span key={p.id}>{i > 0 && ", "}<Link href={`/admin/utilisateurs/${p.id}`} className="text-navy underline">{p.name}</Link></span>)}
          </p>
        ) : (
          <p className="text-sm text-green-800">Tout le monde a un poste.</p>
        )}
      </section>
    </div>
  );
}

export default function Page() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Telephonie />
    </Suspense>
  );
}
