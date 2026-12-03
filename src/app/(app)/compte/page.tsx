import { Suspense } from "react";
import { requireUser } from "@/lib/session";
import { changeOwnPassword, saveNotificationPrefs } from "@/lib/admin-actions";
import { mailDriver } from "@/lib/mail/transport";
import { ActionForm, SubmitButton } from "@/components/client/forms";
import { Avatar, PageSkeleton } from "@/components/ui";

const NOTIFS = [
  { name: "emailOnMention", label: "On me mentionne", help: "Quelqu’un écrit @votre nom dans un canal." },
  { name: "emailOnReply", label: "On répond à mes publications", help: "Réponse à une publication que vous avez lancée ou à laquelle vous avez répondu." },
  { name: "emailOnChat", label: "Je reçois un message privé", help: "Un e-mail au plus toutes les 30 minutes par conversation, pour ne pas vous inonder." },
  { name: "emailOnTeamAdded", label: "On m’ajoute à une équipe", help: "Un propriétaire ou un administrateur vous donne accès à une équipe." },
] as const;

async function Account() {
  const user = await requireUser();
  return (
    <div className="mx-auto w-full max-w-xl space-y-5 p-4 sm:p-8">
      <h1 className="font-display text-xl font-bold text-navy">Mon compte</h1>
      <div className="card flex items-center gap-3 p-5">
        <Avatar name={user.name} color={user.avatarColor} size={48} />
        <div className="min-w-0">
          <p className="truncate font-semibold">{user.name}</p>
          <p className="truncate text-sm text-muted">{user.email}{user.title ? ` · ${user.title}` : ""}</p>
          <p className="mt-0.5 text-xs text-muted">Pour modifier votre nom ou votre adresse, contactez un administrateur.</p>
        </div>
      </div>
      <section id="notifications" className="scroll-mt-4">
      <ActionForm action={saveNotificationPrefs} className="card space-y-3 p-5">
        <div>
          <h2 className="font-semibold">Notifications par e-mail</h2>
          <p className="text-sm text-muted">Recevez un e-mail à <strong>{user.email}</strong> quand :</p>
        </div>
        {NOTIFS.map((n) => (
          <label key={n.name} className="flex cursor-pointer items-start gap-3 rounded-md p-1.5 hover:bg-navy-50/60">
            <input type="checkbox" name={n.name} defaultChecked={user[n.name]} className="mt-1 size-4 accent-coral" />
            <span>
              <span className="block text-sm font-medium">{n.label}</span>
              <span className="block text-xs text-muted">{n.help}</span>
            </span>
          </label>
        ))}
        {mailDriver() === "off" && <p className="rounded-md bg-amber-50 p-2 text-xs text-amber-800">L’envoi d’e-mails est désactivé sur ce serveur : vos choix seront appliqués dès son activation.</p>}
        <div className="flex justify-end"><SubmitButton pendingText="Enregistrement…">Enregistrer</SubmitButton></div>
      </ActionForm>
      </section>
      <ActionForm action={changeOwnPassword} className="card space-y-4 p-5" resetOnOk>
        <h2 className="font-semibold">Changer de mot de passe</h2>
        <div><label className="label" htmlFor="current">Mot de passe actuel</label><input className="input" id="current" name="current" type="password" autoComplete="current-password" required /></div>
        <div><label className="label" htmlFor="next">Nouveau mot de passe</label><input className="input" id="next" name="next" type="password" autoComplete="new-password" minLength={8} required /></div>
        <div><label className="label" htmlFor="confirm">Confirmer</label><input className="input" id="confirm" name="confirm" type="password" autoComplete="new-password" minLength={8} required /></div>
        <div className="flex justify-end"><SubmitButton pendingText="Enregistrement…">Enregistrer</SubmitButton></div>
      </ActionForm>
    </div>
  );
}

export default function Page() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Account />
    </Suspense>
  );
}
