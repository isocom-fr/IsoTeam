import { Suspense, cache } from "react";
import Link from "next/link";
import { requireUser } from "@/lib/session";
import { LogoMark } from "@/components/logo";
import { Avatar } from "@/components/ui";
import { IconSearch } from "@/components/icons";
import { AppLinksGrid, MobileNav, RailNav } from "@/components/client/nav";
import { Presence, CodeCopy, LiveRefresh } from "@/components/client/misc";
import { unreadByConversation } from "@/lib/chat";
import { unreadActivity } from "@/lib/activity-unread";
import { commonStamp } from "@/lib/changes";
import { currentStatus, STATUS_DURATIONS, WORK_LOCATIONS } from "@/lib/status";
import { StatusForm } from "@/components/client/status-form";
import { db } from "@/lib/db";
import { TabBadge } from "@/components/client/tab-badge";
import { PushBanner } from "@/components/client/push";
import { LogoutForm } from "@/components/client/logout-form";
import { pushConfigured, vapidPublicKey } from "@/lib/push";
import { ServiceWorker } from "@/components/client/service-worker";
import { getDevicePolicies, wantsDevice } from "@/lib/device-policy";
import { gmailEnabled } from "@/lib/google-calendar";
import { ThemeSync } from "@/components/client/theme";
import { PresencePicker, WorkLocationRow } from "@/components/client/lotb";
import { HeaderMore } from "@/components/client/header-more";
import { LiveSearch } from "@/components/client/live-search";
import { NextEvent } from "@/components/client/next-event";
import { NavArrows } from "@/components/client/nav-arrows";
import { getLogo } from "@/lib/branding";
import { connection } from "next/server";
import { Popover } from "@/components/client/menu";
import { PrefsSync } from "@/components/client/prefs";
import { FocusFromNotification, QuoteLinks, ReplyShortcuts } from "@/components/client/message-shortcuts";
import { SelectionBar } from "@/components/client/selection";
import { CommandPalette, DraftJanitor, Onboarding } from "@/components/client/lotb-shell";
import { Toasts } from "@/components/client/toast";
import { chosenPresence, effectivePresence } from "@/lib/presence";

/** Raccourcis remplacés par un module intégré (Agenda, Tâches) : masqués pour éviter les doublons. */
const NATIVE = new Set(["agenda", "taches"]);
const notNative = <T extends { label: string }>(l: T) => !NATIVE.has(l.label.normalize("NFD").replace(/\p{M}/gu, "").trim().toLowerCase());

/** Une seule lecture par requête, partagée par la barre latérale, la barre mobile et la pastille. */
const navData = cache(async () => {
  const user = await requireUser();
  const [unread, items, links] = await Promise.all([
    unreadByConversation(user.id).then((m) => m.size),
    unreadActivity(user),
    db.appLink.findMany({ where: { enabled: true }, orderBy: [{ position: "asc" }, { createdAt: "asc" }], select: { id: true, label: true, url: true, icon: true, iconUrl: true } }),
  ]);
  const activity = items.length;
  // Pastille d'Équipes (lot D4) : canaux où une mention (nominative ou collective) n'est pas encore lue.
  const teams = new Set(items.filter((i) => i.kind === "mention" && i.channelId).map((i) => i.channelId)).size;
  return { user, unread, activity, teams, isAdmin: user.role === "ADMIN", links: links.filter(notNative) };
});

/** Surveillance des changements : reçoit l'empreinte rendue avec la page. */
async function Live() {
  const user = await requireUser();
  return <LiveRefresh stamp={await commonStamp(user.id)} />;
}

async function Rail() {
  const { user, unread, activity, teams, isAdmin, links } = await navData();
  return <RailNav showNames={user.showAppNames} unread={unread} activity={activity} teams={teams} isAdmin={isAdmin} links={links} mailCounter={gmailEnabled()} />;
}

async function Mobile() {
  const { unread, activity, teams } = await navData();
  return <MobileNav unread={unread} activity={activity} teams={teams} />;
}

/** Pastille de l'onglet : valeur initiale calculée côté serveur, puis relue par le navigateur. */
async function Badge() {
  const [{ user, unread, activity }, policies] = await Promise.all([navData(), getDevicePolicies()]);
  return <TabBadge initialTotal={unread + activity} enabled={wantsDevice(user, "tab", policies)} iconEnabled={wantsDevice(user, "icon", policies)} />;
}

/** Proposition d'activer les notifications système sur cet appareil (si le canal est actif pour la personne). */
async function PushPrompt() {
  const [{ user }, policies] = await Promise.all([navData(), getDevicePolicies()]);
  if (!pushConfigured() || !wantsDevice(user, "push", policies)) return null;
  // Proposée une fois la prise en main terminée (lot D5).
  return <PushBanner vapidKey={vapidPublicKey()} ready={!!user.onboardedAt} />;
}

/** Prise en main à la première connexion. */
async function FirstRun() {
  const { user } = await navData();
  return (
    <>
      {/* Identifiant lu par les brouillons du navigateur (clé par personne). */}
      <span hidden data-isoteams-user={user.id} />
      <DraftJanitor />
      {!user.onboardedAt && <Onboarding name={user.name.split(" ")[0]} />}
    </>
  );
}

/** Apparence enregistrée dans le compte, recopiée sur l'appareil. */
async function Prefs() {
  const { user } = await navData();
  return <PrefsSync prefs={{ enterSends: user.enterSends, quickReactions: user.quickReactions, skinTone: user.skinTone, rightClickActions: user.rightClickActions }} />;
}

async function Theme() {
  const { user } = await navData();
  return <ThemeSync theme={user.theme} density={user.density} />;
}

async function UserMenu() {
  const { user, links } = await navData();
  const status = currentStatus(user);
  return (
    <Popover
      label="Mon compte"
      width={288}
      button={
        <span className="relative rounded-full ring-2 ring-white/70">
          <Avatar id={user.id} name={user.name} color={user.avatarColor} size={30} />
          {/* Notifications suspendues : petite pastille cloche barrée. */}
          {user.notifPausedUntil && user.notifPausedUntil > new Date() && (
            <span className="absolute -left-1 -top-1 flex h-4 w-4 items-center justify-center rounded-full bg-amber-400 text-[9px] text-navy" title="Notifications suspendues" aria-label="Notifications suspendues">
              🔕
            </span>
          )}
        </span>
      }
    >
      <div>
        <div className="mb-2 flex items-center justify-between">
          <span className="font-display text-sm font-bold text-navy">ISOCOM</span>
          <LogoutForm />
        </div>
        <div className="flex items-center gap-3">
          <Avatar id={user.id} name={user.name} color={user.avatarColor} size={48} />
          <div className="min-w-0">
            <p className="truncate font-semibold">{user.name}</p>
            <p className="truncate text-xs text-muted">{user.email}</p>
            {user.title && <p className="truncate text-xs text-muted">{user.title}</p>}
          </div>
        </div>
        {/* La personne affiche ce menu : elle utilise IsoTeams en ce moment (son dernier signal peut dater de son arrivée). */}
        <PresencePicker userId={user.id} chosen={chosenPresence(user)} current={effectivePresence({ ...user, lastSeenAt: new Date() })} until={chosenPresence(user) && user.presenceExpiresAt ? user.presenceExpiresAt.toISOString() : null} pausedUntil={user.notifPausedUntil && user.notifPausedUntil > new Date() ? user.notifPausedUntil.toISOString() : null} />
        <StatusForm
          message={status.message ?? ""}
          location={status.location ?? ""}
          locations={Object.entries(WORK_LOCATIONS)}
          durations={STATUS_DURATIONS.map(([v, l]) => [v, l])}
          expiresAt={status.message && user.statusExpiresAt ? user.statusExpiresAt.toISOString() : null}
          showOnWrite={user.statusShowOnWrite}
          withLocation={false}
        />
        <WorkLocationRow location={status.location} />
        <div className="mt-3 space-y-0.5 border-t border-line pt-2 text-sm">
          <Link prefetch={false} href="/compte" className="block rounded px-2 py-1.5 hover:bg-paper">Paramètres</Link>
          <Link prefetch={false} href="/enregistres" className="block rounded px-2 py-1.5 hover:bg-paper">Éléments enregistrés</Link>
          {user.role === "ADMIN" && <Link prefetch={false} href="/admin" className="block rounded px-2 py-1.5 hover:bg-paper">Administration</Link>}
        </div>
        {links.length > 0 && (
          <div className="mt-2 border-t border-line pt-2 md:hidden">
            <p className="px-2 pb-1 text-xs font-semibold uppercase tracking-wide text-muted">Applications</p>
            <AppLinksGrid links={links} mailCounter={gmailEnabled()} />
          </div>
        )}
      </div>
    </Popover>
  );
}

function DefaultLogo() {
  return (
    <>
      <LogoMark size={28} onDark />
      <span className="font-display text-[17px] font-bold tracking-tight">
        Iso<span className="text-coral">Teams</span>
      </span>
    </>
  );
}

/** Logo choisi par un administrateur (Administration › Apparence), sinon le logo IsoTeams. */
async function HeaderLogo() {
  await connection(); // lu à chaque requête (jamais pendant le rendu préalable du build)
  const logo = await getLogo();
  if (!logo) return <DefaultLogo />;
  // eslint-disable-next-line @next/next/no-img-element -- image servie par l'appli, dimensions inconnues (logo libre)
  return <img src={`/api/logo?v=${logo.v}`} alt="IsoTeams" className="h-8 w-auto max-w-[180px] object-contain" />;
}

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex h-dvh flex-col overflow-clip">
      <Presence />
      <CodeCopy />
      <Suspense fallback={null}>
        <Live />
      </Suspense>
      <ReplyShortcuts />
      <FocusFromNotification />
      <QuoteLinks />
      {/* usePathname : hors du rendu préalable, dans une limite Suspense. */}
      <Suspense fallback={null}>
        <SelectionBar />
      </Suspense>
      <ServiceWorker />
      <Suspense fallback={null}>
        <Badge />
      </Suspense>
      <Suspense fallback={null}>
        <Theme />
      </Suspense>
      <Suspense fallback={null}>
        <Prefs />
      </Suspense>
      <Suspense fallback={null}>
        <FirstRun />
      </Suspense>
      <CommandPalette />
      <Toasts />
      {/* Écran large : trois colonnes égales autour de la recherche, qui reste au centre (lot F).
          À gauche le logo et les flèches Précédent / Suivant, à droite le prochain événement, « … » et l'avatar. */}
      <header className="flex h-12 shrink-0 items-center gap-3 bg-navy px-3 text-white lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,36rem)_minmax(0,1fr)]">
        <div className="flex min-w-0 shrink-0 items-center gap-2 lg:justify-between">
          <Link prefetch={false} href="/accueil" className="flex shrink-0 items-center gap-2 md:w-[260px] lg:w-auto lg:pr-2" aria-label="IsoTeams, accueil">
            <Suspense fallback={<DefaultLogo />}>
              <HeaderLogo />
            </Suspense>
          </Link>
          <Suspense fallback={null}>
            <NavArrows />
          </Suspense>
        </div>
        {/* usePathname : dans une limite Suspense (rendu préalable). */}
        <Suspense fallback={<div className="mx-auto hidden w-full max-w-xl sm:block" />}>
          <LiveSearch />
        </Suspense>
        <div className="ml-auto flex shrink-0 items-center gap-1 lg:ml-0 lg:min-w-0 lg:shrink">
          {/* Prochain événement de l'agenda, juste à droite de la recherche (écrans larges). */}
          <NextEvent />
          <Link prefetch={false} href="/recherche" className="rounded p-1.5 hover:bg-white/10 sm:hidden" aria-label="Rechercher">
            <IconSearch width={20} height={20} />
          </Link>
          <div className="flex shrink-0 items-center gap-1 lg:ml-auto">
            <HeaderMore />
            <Suspense fallback={<span className="block h-8 w-8 rounded-full bg-white/15" />}>
              <UserMenu />
            </Suspense>
          </div>
        </div>
      </header>
      <Suspense fallback={null}>
        <PushPrompt />
      </Suspense>
      <div className="flex min-h-0 flex-1">
        <aside className="hidden min-h-0 w-[68px] shrink-0 flex-col items-center overflow-clip border-r border-line bg-[#ebebeb] md:flex">
          <Suspense fallback={null}>
            <Rail />
          </Suspense>
        </aside>
        <div className="flex min-w-0 flex-1 flex-col overflow-y-auto pb-14 md:pb-0">{children}</div>
      </div>
      <Suspense fallback={null}>
        <Mobile />
      </Suspense>
    </div>
  );
}
