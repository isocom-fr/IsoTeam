import { Suspense } from "react";
import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/session";
import { adminSaveEmailPolicies } from "@/lib/admin-actions";
import { EMAIL_KINDS, getPolicies } from "@/lib/mail/policy";
import { mailDriver } from "@/lib/mail/transport";
import { ActionForm, SubmitButton } from "@/components/client/forms";
import { PageSkeleton } from "@/components/ui";

export const metadata = { title: "Notifications par e-mail" };

async function Policies() {
  await requireAdmin();
  const policies = await getPolicies();
  const counts = await Promise.all(
    EMAIL_KINDS.map((k) => db.user.count({ where: { active: true, NOT: { [k.field]: null } } })),
  );
  return (
    <div className="mx-auto max-w-4xl space-y-4 p-4 sm:p-8">
      <p className="text-sm text-muted">
        Valeur par défaut de chaque type d’e-mail pour tous les utilisateurs. Chacun peut ensuite changer ses choix dans « Mon compte », sauf pour les types verrouillés : la valeur ci-dessous s’impose alors à tous.
      </p>
      {mailDriver() === "off" && <p className="rounded-md bg-amber-50 p-2 text-xs text-amber-800">L’envoi d’e-mails est désactivé sur ce serveur : ces réglages s’appliqueront dès son activation.</p>}
      <ActionForm action={adminSaveEmailPolicies} className="card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-paper text-left text-xs uppercase tracking-wide text-muted">
              <tr>
                <th className="px-4 py-2 font-semibold">Type d’e-mail</th>
                <th className="px-3 py-2 text-center font-semibold">Envoyé par défaut</th>
                <th className="px-3 py-2 text-center font-semibold">Verrouillé</th>
                <th className="px-3 py-2 text-center font-semibold">Effacer les choix personnels</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {EMAIL_KINDS.map((k, i) => (
                <tr key={k.kind}>
                  <td className="px-4 py-3">
                    <span className="block font-medium">{k.label}</span>
                    <span className="block text-xs text-muted">{k.help}</span>
                  </td>
                  <td className="px-3 py-3 text-center">
                    <input type="checkbox" name={`default_${k.kind}`} defaultChecked={policies[k.kind].defaultOn} aria-label={`${k.label} : envoyé par défaut`} className="size-4 accent-coral" />
                  </td>
                  <td className="px-3 py-3 text-center">
                    <input type="checkbox" name={`locked_${k.kind}`} defaultChecked={policies[k.kind].locked} aria-label={`${k.label} : verrouillé`} className="size-4 accent-coral" />
                  </td>
                  <td className="px-3 py-3 text-center">
                    <input type="checkbox" name={`reset_${k.kind}`} aria-label={`${k.label} : effacer les choix personnels`} className="size-4 accent-coral" />
                    <span className="block text-[11px] text-muted">{counts[i]} choix personnalisé{counts[i] > 1 ? "s" : ""}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="flex items-center justify-between gap-3 border-t border-line p-4">
          <p className="text-xs text-muted">« Effacer » remet tout le monde sur la valeur par défaut pour ce type. Les autres réglages (tranquillité, blocage pendant l’utilisation) restent personnels.</p>
          <SubmitButton pendingText="Enregistrement…">Enregistrer</SubmitButton>
        </div>
      </ActionForm>
    </div>
  );
}

export default function Page() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Policies />
    </Suspense>
  );
}
