import { Suspense } from "react";
import { PhotoUpload } from "@/components/client/photo-upload";
import { requireUser } from "@/lib/session";
import { changeOwnPassword } from "@/lib/admin-actions";
import { toHHMM } from "@/lib/mail/quiet";
import { NotificationPrefs } from "@/components/client/notification-prefs";
import { mailDriver } from "@/lib/mail/transport";
import { EMAIL_KINDS, effectivePrefs, getPolicies } from "@/lib/mail/policy";
import { ActionForm, SubmitButton } from "@/components/client/forms";
import { DevicePrefs } from "@/components/client/device-prefs";
import { DEVICE_CHANNELS, getDevicePolicies, wantsDevice } from "@/lib/device-policy";
import { pushConfigured, vapidPublicKey } from "@/lib/push";
import { db } from "@/lib/db";
import { Avatar, PageSkeleton } from "@/components/ui";
import { calendarEnabled, gmailEnabled } from "@/lib/google-calendar";
import { hasGmailScope } from "@/lib/gmail";
import { connectGmail, disconnectGmail } from "@/lib/calendar-actions";
import { DensityPicker, ThemePicker } from "@/components/client/theme";
import { MoreSettings } from "@/components/client/lotb";
import { ListPrefs } from "@/components/client/list-prefs";
import { ComposePrefsForm, QuickReactionsEditor } from "@/components/client/compose-prefs";

async function Account() {
  const user = await requireUser();
  const [policies, device] = await Promise.all([getPolicies(), getDevicePolicies()]);
  const channels = DEVICE_CHANNELS.filter((c) => device[c.channel].enabled && ((c.channel !== "push" && c.channel !== "preview") || pushConfigured())).map((c) => ({
    field: c.field,
    label: c.label,
    help: c.help,
    locked: device[c.channel].locked,
    value: wantsDevice(user, c.channel, device),
  }));
  const kinds = EMAIL_KINDS.map((k) => ({ field: k.field, label: k.label, help: k.help, ...policies[k.kind] }));
  return (
    <div className="mx-auto w-full max-w-xl space-y-5 p-4 sm:p-8">
      <h1 className="font-display text-xl font-bold text-navy">Mon compte</h1>
      <div className="card flex items-center gap-3 p-5">
        <Avatar id={user.id} name={user.name} color={user.avatarColor} size={48} />
        <div className="min-w-0">
          <p className="truncate font-semibold">{user.name}</p>
          <p className="truncate text-sm text-muted">{user.email}{user.title ? ` · ${user.title}` : ""}</p>
          <p className="mt-0.5 text-xs text-muted">Pour modifier votre nom ou votre adresse, contactez un administrateur.</p>
        </div>
      </div>
      {channels.length > 0 && (
        <DevicePrefs
          channels={channels}
          push={pushConfigured() && wantsDevice(user, "push", device) ? { vapidKey: vapidPublicKey(), devices: await db.pushSubscription.count({ where: { userId: user.id } }) } : null}
        />
      )}
      <section className="card space-y-3 p-5">
        <h2 className="font-semibold">Photo de profil</h2>
        <PhotoUpload kind="u" id={user.id} label="Changer la photo" preview={<Avatar id={user.id} name={user.name} color={user.avatarColor} size={64} />} />
      </section>
      <section id="apparence" className="card scroll-mt-4 space-y-3 p-5">
        <h2 className="font-semibold">Apparence</h2>
        <ThemePicker initial={user.theme} />
        <h3 className="mb-2 mt-5 text-sm font-semibold">Densité</h3>
        <DensityPicker initial={user.density} />
      </section>
      <section id="redaction" className="card scroll-mt-4 space-y-4 p-5">
        <h2 className="font-semibold">Rédaction et messages</h2>
        <ComposePrefsForm />
        <details className="rounded-lg border border-line p-3">
          <summary className="cursor-pointer text-sm font-medium">Personnaliser les réactions rapides et la teinte de peau</summary>
          <div className="mt-3">
            <QuickReactionsEditor />
          </div>
        </details>
      </section>
      <section id="liste" className="card scroll-mt-4 space-y-3 p-5">
        <h2 className="font-semibold">Conversations et canaux</h2>
        <ListPrefs mutedSection={user.listMutedSection} preview={user.listPreview} oldestFirst={user.channelOldestFirst} />
      </section>
      <section id="preferences" className="card scroll-mt-4 space-y-3 p-5">
        <h2 className="font-semibold">Son, résumé et prise en main</h2>
        <MoreSettings weekly={user.weeklyDigest} mailOn={mailDriver() !== "off"} sound={user.notifSound} tabFlash={user.tabFlash} />
      </section>
      {gmailEnabled() && (
        <section id="mail" className="card scroll-mt-4 space-y-3 p-5">
          <h2 className="font-semibold">Mails non lus</h2>
          {(await hasGmailScope(user.id)) ? (
            <>
              <p className="text-sm text-muted">
                Activé. Le nombre de mails non lus de votre boîte de réception Gmail s’affiche sur le raccourci Mail de la barre latérale (sur ordinateur). IsoTeams ne lit que ce compteur, jamais le contenu de vos mails.
              </p>
              <form action={disconnectGmail}>
                <button className="text-xs text-muted underline hover:text-text">
                  {calendarEnabled() ? "Déconnecter mon compte Google (compteur de mails et agenda)" : "Déconnecter mon compte Google"}
                </button>
              </form>
            </>
          ) : (
            <>
              <p className="text-sm text-muted">
                Affichez le nombre de mails non lus de votre boîte de réception Gmail sur le raccourci Mail de la barre latérale. Google vous demandera une seule fois l’autorisation. IsoTeams ne lit que ce compteur, jamais le contenu de vos mails.
              </p>
              <form action={connectGmail}>
                <button className="btn btn-primary">Afficher mes mails non lus</button>
              </form>
            </>
          )}
        </section>
      )}
      <section id="notifications" className="scroll-mt-4">
        <NotificationPrefs
          email={user.email}
          mailOff={mailDriver() === "off"}
          kinds={kinds}
          initial={{
            kinds: effectivePrefs(user, policies),
            emailSkipWhenActive: user.emailSkipWhenActive,
            quietEnabled: user.quietEnabled,
            quietStart: toHHMM(user.quietStart),
            quietEnd: toHHMM(user.quietEnd),
            quietWeekend: user.quietWeekend,
          }}
        />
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
