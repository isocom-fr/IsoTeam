import { Suspense } from "react";
import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/session";
import { adminSaveDevicePolicies, adminSaveEmailPolicies, adminSendTestMail } from "@/lib/admin-actions";
import { DEVICE_CHANNELS, getDevicePolicies } from "@/lib/device-policy";
import { pushConfigured } from "@/lib/push";
import { EMAIL_KINDS, getPolicies } from "@/lib/mail/policy";
import { mailDriver } from "@/lib/mail/transport";
import { ActionForm, SubmitButton } from "@/components/client/forms";
import { PageSkeleton } from "@/components/ui";

export const metadata = { title: "Notifications" };

async function Policies() {
  await requireAdmin();
  const [policies, device] = await Promise.all([getPolicies(), getDevicePolicies()]);
  const [counts, deviceCounts, devices] = await Promise.all([
    Promise.all(EMAIL_KINDS.map((k) => db.user.count({ where: { active: true, NOT: { [k.field]: null } } }))),
    Promise.all(DEVICE_CHANNELS.map((c) => db.user.count({ where: { active: true, NOT: { [c.field]: null } } }))),
    db.pushSubscription.groupBy({ by: ["userId"], _count: true }).then((r) => ({ people: r.length, total: r.reduce((n, x) => n + x._count, 0) })),
  ]);
  // Messagerie en panne : visible ici (audit du 28/12/2026 : les e-mails étaient abandonnés sans que personne le sache).
  const [stuck, lastFailure] = await Promise.all([
    db.emailOutbox.groupBy({ by: ["userId"], where: { sentAt: null, attempts: { gte: 3 } }, _count: true }).then((r) => r.reduce((n, x) => n + x._count, 0)),
    db.emailOutbox.findFirst({ where: { sentAt: null, attempts: { gte: 3 } }, orderBy: { createdAt: "desc" }, select: { lastError: true } }),
  ]);
  return (
    <div className="mx-auto max-w-4xl space-y-4 p-4 sm:p-8">
      {stuck > 0 && (
        <p role="alert" className="rounded-md bg-red-50 p-3 text-sm text-red-700">
          {stuck} e-mail{stuck > 1 ? "s" : ""} non envoyé{stuck > 1 ? "s" : ""} après plusieurs essais. Dernière erreur : {lastFailure?.lastError?.slice(0, 200) ?? "inconnue"}
        </p>
      )}
      <h2 className="font-display text-lg font-bold text-navy">Sur l’appareil</h2>
      <p className="text-sm text-muted">
        « Activé » coupe ou ouvre le canal pour tout le monde. La valeur par défaut s’applique à chacun, qui peut la changer dans « Mon compte », sauf si elle est verrouillée.
      </p>
      {!pushConfigured() && (
        <p className="rounded-md bg-amber-50 p-2 text-xs text-amber-800">Les notifications système ne sont pas configurées sur ce serveur (clés VAPID absentes) : ce canal reste inactif tant qu’elles ne sont pas définies.</p>
      )}
      <ActionForm action={adminSaveDevicePolicies} className="card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-paper text-left text-xs uppercase tracking-wide text-muted">
              <tr>
                <th className="px-4 py-2 font-semibold">Canal</th>
                <th className="px-3 py-2 text-center font-semibold">Activé</th>
                <th className="px-3 py-2 text-center font-semibold">Par défaut</th>
                <th className="px-3 py-2 text-center font-semibold">Verrouillé</th>
                <th className="px-3 py-2 text-center font-semibold">Effacer les choix personnels</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {DEVICE_CHANNELS.map((c, i) => (
                <tr key={c.channel}>
                  <td className="px-4 py-3">
                    <span className="block font-medium">{c.label}</span>
                    <span className="block text-xs text-muted">{c.help}</span>
                  </td>
                  <td className="px-3 py-3 text-center">
                    <input type="checkbox" name={`enabled_${c.channel}`} defaultChecked={device[c.channel].enabled} aria-label={`${c.label} : activé`} className="size-4 accent-coral" />
                  </td>
                  <td className="px-3 py-3 text-center">
                    <input type="checkbox" name={`default_${c.channel}`} defaultChecked={device[c.channel].defaultOn} aria-label={`${c.label} : par défaut`} className="size-4 accent-coral" />
                  </td>
                  <td className="px-3 py-3 text-center">
                    <input type="checkbox" name={`locked_${c.channel}`} defaultChecked={device[c.channel].locked} aria-label={`${c.label} : verrouillé`} className="size-4 accent-coral" />
                  </td>
                  <td className="px-3 py-3 text-center">
                    <input type="checkbox" name={`reset_${c.channel}`} aria-label={`${c.label} : effacer les choix personnels`} className="size-4 accent-coral" />
                    <span className="block text-[11px] text-muted">{deviceCounts[i]} choix personnalisé{deviceCounts[i] > 1 ? "s" : ""}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="flex items-center justify-between gap-3 border-t border-line p-4">
          <p className="text-xs text-muted">Notifications système : {devices.total} appareil{devices.total > 1 ? "s" : ""} abonné{devices.total > 1 ? "s" : ""} pour {devices.people} personne{devices.people > 1 ? "s" : ""}. Chacun active les notifications sur chaque appareil depuis « Mon compte » ou le bandeau proposé dans IsoTeams.</p>
          <SubmitButton pendingText="Enregistrement…">Enregistrer</SubmitButton>
        </div>
      </ActionForm>

      <h2 className="pt-4 font-display text-lg font-bold text-navy">Par e-mail</h2>
      <p className="text-sm text-muted">
        Valeur par défaut de chaque type d’e-mail pour tous les utilisateurs. Chacun peut ensuite changer ses choix dans « Mon compte », sauf pour les types verrouillés : la valeur ci-dessous s’impose alors à tous.
      </p>
      {mailDriver() === "off" && <p className="rounded-md bg-amber-50 p-2 text-xs text-amber-800">L’envoi d’e-mails est désactivé sur ce serveur : ces réglages s’appliqueront dès son activation.</p>}
      {mailDriver() !== "off" && (
        <ActionForm action={adminSendTestMail} className="flex flex-wrap items-center gap-3">
          <SubmitButton pendingText="Envoi…">M’envoyer un e-mail de test</SubmitButton>
        </ActionForm>
      )}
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
