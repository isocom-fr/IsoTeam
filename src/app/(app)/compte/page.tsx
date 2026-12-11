import { Suspense } from "react";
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

async function Account() {
  const user = await requireUser();
  const [policies, device] = await Promise.all([getPolicies(), getDevicePolicies()]);
  const channels = DEVICE_CHANNELS.filter((c) => device[c.channel].enabled && (c.channel !== "push" || pushConfigured())).map((c) => ({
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
        <Avatar name={user.name} color={user.avatarColor} size={48} />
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
