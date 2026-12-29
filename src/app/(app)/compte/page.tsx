import { Suspense } from "react";
import { PhotoUpload } from "@/components/client/photo-upload";
import { requireUser } from "@/lib/session";
import { changeOwnPassword } from "@/lib/admin-actions";
import { toHHMM } from "@/lib/mail/quiet";
import { NotificationPrefs } from "@/components/client/notification-prefs";
import { mailDriver } from "@/lib/mail/transport";
import { EMAIL_KINDS, effectivePrefs, getPolicies } from "@/lib/mail/policy";
import { ActionForm, ConfirmAction, SubmitButton, SafeForm } from "@/components/client/forms";
import { logoutEverywhere } from "@/lib/actions";
import { DevicePrefs } from "@/components/client/device-prefs";
import { DEVICE_CHANNELS, getDevicePolicies, wantsDevice } from "@/lib/device-policy";
import { pushConfigured, vapidPublicKey } from "@/lib/push";
import { db } from "@/lib/db";
import { Avatar, PageSkeleton } from "@/components/ui";
import { calendarEnabled, gmailEnabled } from "@/lib/google-calendar";
import { hasGmailScope } from "@/lib/gmail";
import { connectGmail, disconnectGmail } from "@/lib/calendar-actions";
import { AppNamesToggle, DensityPicker, ThemePicker } from "@/components/client/theme";
import { MoreSettings } from "@/components/client/lotb";
import { ListPrefs } from "@/components/client/list-prefs";
import { ComposePrefsForm, QuickReactionsEditor } from "@/components/client/compose-prefs";
import { SettingsGroupSection, SettingsShell } from "@/components/client/settings-shell";
import { McpAccountSection } from "@/components/mcp-account";
import { activeAccess, getMcpSettings } from "@/lib/mcp/core";
import { OpenFollowPrefs } from "@/components/client/open-follow-prefs";
import { Bell, Bot, CalendarDays, KeyRound, MessagesSquare, Palette, UserRound } from "lucide-react";

/** Bloc filtrable par « Rechercher dans les paramètres ». */
function B({ children }: { children: React.ReactNode }) {
  return <div data-settings-block>{children}</div>;
}

async function Account({ searchParams }: { searchParams: PageProps<"/compte">["searchParams"] }) {
  const user = await requireUser();
  const passwordChanged = (await searchParams).mdp === "ok";
  // Toutes les lectures de la page en une fois (audit React du 23/12/2026) ; l'accès aux agents dépend du réglage.
  const [policies, device, mcpSettings, pushDevices, gmailScope] = await Promise.all([
    getPolicies(),
    getDevicePolicies(),
    getMcpSettings(),
    pushConfigured() ? db.pushSubscription.count({ where: { userId: user.id } }) : 0,
    gmailEnabled() ? hasGmailScope(user.id) : false,
  ]);
  const channels = DEVICE_CHANNELS.filter((c) => device[c.channel].enabled && ((c.channel !== "push" && c.channel !== "preview") || pushConfigured())).map((c) => ({
    field: c.field,
    label: c.label,
    help: c.help,
    locked: device[c.channel].locked,
    value: wantsDevice(user, c.channel, device),
  }));
  const kinds = EMAIL_KINDS.map((k) => ({ field: k.field, label: k.label, help: k.help, ...policies[k.kind] }));
  const googleOn = gmailEnabled();
  const mcpAccess = mcpSettings.enabled ? await activeAccess(user.id) : null;
  const groups = [
    { id: "general", label: "Général" },
    { id: "notif", label: "Notifications" },
    { id: "affichage", label: "Apparence" },
    { id: "conversations", label: "Conversations et canaux" },
    ...(googleOn ? [{ id: "agenda", label: "Agenda et Google" }] : []),
    ...(mcpAccess ? [{ id: "agents", label: "Agents IA" }] : []),
    { id: "compte", label: "Compte" },
  ];
  return (
    <SettingsShell groups={groups}>
      {passwordChanged && (
        <p role="status" className="rounded-md bg-brand-soft px-3 py-2 text-sm text-brand">Mot de passe modifié. Vos autres appareils et vos agents IA devront se reconnecter.</p>
      )}
      <SettingsGroupSection id="general" icon={<UserRound size={18} />} label="Général">
        <B>
          <div className="card flex items-center gap-3 p-5">
            <Avatar id={user.id} name={user.name} color={user.avatarColor} size={48} />
            <div className="min-w-0">
              <p className="truncate font-semibold">{user.name}</p>
              <p className="truncate text-sm text-muted">{user.email}{user.title ? ` · ${user.title}` : ""}</p>
              <p className="mt-0.5 text-xs text-muted">Pour modifier votre nom, votre adresse, votre service ou votre responsable, contactez un administrateur.</p>
            </div>
          </div>
        </B>
        <B>
          <section className="card space-y-3 p-5">
            <h3 className="font-semibold">Photo de profil</h3>
            <PhotoUpload kind="u" id={user.id} label="Changer la photo" preview={<Avatar id={user.id} name={user.name} color={user.avatarColor} size={64} />} />
          </section>
        </B>
      </SettingsGroupSection>

      <SettingsGroupSection id="notif" icon={<Bell size={18} />} label="Notifications">
        {channels.length > 0 && (
          <B>
            <DevicePrefs
              channels={channels}
              push={pushConfigured() && wantsDevice(user, "push", device) ? { vapidKey: vapidPublicKey(), devices: pushDevices } : null}
            />
          </B>
        )}
        <B>
          <section id="preferences" className="card scroll-mt-4 space-y-3 p-5">
            <h3 className="font-semibold">Son, résumé et prise en main</h3>
            <MoreSettings weekly={user.weeklyDigest} mailOn={mailDriver() !== "off"} sound={user.notifSound} tabFlash={user.tabFlash} />
          </section>
        </B>
        <B>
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
        </B>
      </SettingsGroupSection>

      <SettingsGroupSection id="affichage" icon={<Palette size={18} />} label="Apparence">
        <B>
          <section id="apparence" className="card scroll-mt-4 space-y-3 p-5">
            <h3 className="font-semibold">Thème</h3>
            <ThemePicker initial={user.theme} />
          </section>
        </B>
        <B>
          <section className="card space-y-3 p-5">
            <h3 className="font-semibold">Densité</h3>
            <DensityPicker initial={user.density} />
          </section>
        </B>
        <B>
          <section className="card space-y-3 p-5">
            <h3 className="font-semibold">Barre de gauche</h3>
            <AppNamesToggle initial={user.showAppNames} />
          </section>
        </B>
      </SettingsGroupSection>

      <SettingsGroupSection id="conversations" icon={<MessagesSquare size={18} />} label="Conversations et canaux">
        <B>
          <section id="redaction" className="card scroll-mt-4 space-y-4 p-5">
            <h3 className="font-semibold">Rédaction et messages</h3>
            <ComposePrefsForm />
            <details className="rounded-lg border border-line p-3">
              <summary className="cursor-pointer text-sm font-medium">Personnaliser les réactions rapides et la teinte de peau</summary>
              <div className="mt-3">
                <QuickReactionsEditor />
              </div>
            </details>
          </section>
        </B>
        <B>
          <section id="ouverture" className="card scroll-mt-4 space-y-3 p-5">
            <h3 className="font-semibold">Ouverture et suivi des fils</h3>
            <OpenFollowPrefs initial={{ openAt: user.openAt, followStarted: user.followStarted, followReplied: user.followReplied, followMentioned: user.followMentioned }} />
          </section>
        </B>
        <B>
          <section id="liste" className="card scroll-mt-4 space-y-3 p-5">
            <h3 className="font-semibold">Liste des conversations et des canaux</h3>
            <ListPrefs mutedSection={user.listMutedSection} preview={user.listPreview} oldestFirst={user.channelOldestFirst} />
          </section>
        </B>
      </SettingsGroupSection>

      {googleOn && (
        <SettingsGroupSection id="agenda" icon={<CalendarDays size={18} />} label="Agenda et Google">
          <B>
            <section id="mail" className="card scroll-mt-4 space-y-3 p-5">
              <h3 className="font-semibold">Mails non lus et agenda Google</h3>
              {gmailScope ? (
                <>
                  <p className="text-sm text-muted">
                    Activé. Le nombre de mails non lus de votre boîte de réception Gmail s’affiche sur le raccourci Mail de la barre latérale (sur ordinateur). IsoTeams ne lit que ce compteur, jamais le contenu de vos mails.
                  </p>
                  <SafeForm action={disconnectGmail}>
                    <button className="text-xs text-muted underline hover:text-text">
                      {calendarEnabled() ? "Déconnecter mon compte Google (compteur de mails et agenda)" : "Déconnecter mon compte Google"}
                    </button>
                  </SafeForm>
                </>
              ) : (
                <>
                  <p className="text-sm text-muted">
                    Affichez le nombre de mails non lus de votre boîte de réception Gmail sur le raccourci Mail de la barre latérale. Google vous demandera une seule fois l’autorisation. IsoTeams ne lit que ce compteur, jamais le contenu de vos mails.
                  </p>
                  <SafeForm action={connectGmail}>
                    <button className="btn btn-primary">Afficher mes mails non lus</button>
                  </SafeForm>
                </>
              )}
            </section>
          </B>
        </SettingsGroupSection>
      )}

      {mcpAccess && (
        <SettingsGroupSection id="agents" icon={<Bot size={18} />} label="Agents IA">
          <B>
            <McpAccountSection userId={user.id} access={mcpAccess} settings={mcpSettings} />
          </B>
        </SettingsGroupSection>
      )}

      <SettingsGroupSection id="compte" icon={<KeyRound size={18} />} label="Compte">
        <B>
          <ActionForm action={changeOwnPassword} className="card space-y-4 p-5" resetOnOk>
            <h3 className="font-semibold">Changer de mot de passe</h3>
            <div><label className="label" htmlFor="current">Mot de passe actuel</label><input className="input" id="current" name="current" type="password" autoComplete="current-password" required /></div>
            <div><label className="label" htmlFor="next">Nouveau mot de passe</label><input className="input" id="next" name="next" type="password" autoComplete="new-password" minLength={8} required /></div>
            <div><label className="label" htmlFor="confirm">Confirmer</label><input className="input" id="confirm" name="confirm" type="password" autoComplete="new-password" minLength={8} required /></div>
            <div className="flex justify-end"><SubmitButton pendingText="Enregistrement…">Enregistrer</SubmitButton></div>
          </ActionForm>
        </B>
        <B>
          <section className="card flex flex-wrap items-center justify-between gap-3 p-5">
            <div>
              <h3 className="font-semibold">Se déconnecter de tous les appareils</h3>
              <p className="text-sm text-muted">Téléphone perdu, ordinateur partagé : toutes vos sessions sont fermées, celle-ci comprise.</p>
            </div>
            <ConfirmAction action={logoutEverywhere} confirmText="Fermer toutes vos sessions IsoTeams, y compris celle-ci ?" className="btn btn-outline">
              Déconnecter partout
            </ConfirmAction>
          </section>
        </B>
      </SettingsGroupSection>
    </SettingsShell>
  );
}

export default function Page(props: PageProps<"/compte">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Account searchParams={props.searchParams} />
    </Suspense>
  );
}
