import Link from "next/link";
import { Suspense } from "react";
import { AtSign, CalendarDays, ListChecks, CheckCircle2, Mail, MessageCircle, SquareKanban, Users, Video } from "lucide-react";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { channelVisibleWhere } from "@/lib/channel-access-rules";
import { channelSidebarState } from "@/lib/channel-state";
import { conversationTitle, lastMessages, unreadByConversation } from "@/lib/chat";
import { loadActivity } from "@/lib/activity";
import { pendingAcksFor } from "@/lib/acks";
import { plainText } from "@/lib/emojis";
import { shownEvents, upcomingAgenda } from "@/lib/agenda-feed";
import { addDays, dayStart, today, fmtDayLong } from "@/lib/agenda";
import { calendarEnabled, gmailEnabled } from "@/lib/google-calendar";
import { hasGmailScope, mailDown, mailPreview, mailUnread } from "@/lib/gmail";
import { connectGoogleCalendar, connectMailPreview } from "@/lib/calendar-actions";
import { effectivePresence, PRESENCES } from "@/lib/presence";
import { currentStatus } from "@/lib/status";
import { todayAbsences, withAbsence } from "@/lib/absences";
import { HomeCalendarsPicker } from "@/components/client/home-calendars";
import { HomeCustomize } from "@/components/client/home-customize";
import { normalizeHomeLayout, visibleHomeBlocks, type HomeBlockId } from "@/lib/home-layout";
import { dueState, myCardsWhere } from "@/lib/tasks";
import { projectBackground } from "@/lib/task-colors";
import { channelLabel } from "@/components/channel-header";
import { Avatar, Skeleton } from "@/components/ui";
import { LocalTime } from "@/components/client/misc";
import { SafeForm } from "@/components/client/forms";

export const metadata = { title: "Accueil" };

const SHOWN = 6;
const TZ = "Europe/Paris";
const hm = new Intl.DateTimeFormat("fr-FR", { timeZone: TZ, hour: "2-digit", minute: "2-digit" });
const dayHeading = new Intl.DateTimeFormat("fr-FR", { timeZone: "UTC", weekday: "long", day: "numeric", month: "long" });
const dueFmt = new Intl.DateTimeFormat("fr-FR", { timeZone: TZ, day: "numeric", month: "short" });
const DUE: Record<string, string> = { done: "text-green-800", late: "font-semibold text-red-700", soon: "font-semibold text-amber-800", later: "text-muted" };

/* ---------- Cadre commun d'un bloc ---------- */

function Block({ title, icon, href, hrefLabel = "Voir tout", external = false, count, extra, children }: { title: string; icon: React.ReactNode; href?: string; hrefLabel?: string; external?: boolean; count?: number; extra?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="card flex min-h-[180px] flex-col p-4" aria-label={title}>
      <header className="mb-3 flex items-center gap-2">
        <span className="text-navy" aria-hidden>{icon}</span>
        <h2 className="text-[12.5px] font-bold uppercase tracking-wide text-muted">{title}</h2>
        {count !== undefined && count > 0 && <span className="rounded-full bg-coral px-1.5 text-[11px] font-bold leading-[18px] text-white">{count > 99 ? "99+" : count}</span>}
        {/* Réglage (ex. agendas) juste avant le lien ; même chevron « › » pour tous les liens, Gmail compris (lot H). */}
        {(extra || href) && (
          <span className="ml-auto flex items-center gap-1.5">
            {extra}
            {href &&
              (external ? (
                <a href={href} target="_blank" rel="noopener noreferrer" className="text-[12.5px] font-semibold text-navy hover:underline">
                  {hrefLabel} ›
                </a>
              ) : (
                <Link href={href} className="text-[12.5px] font-semibold text-navy hover:underline">
                  {hrefLabel} ›
                </Link>
              ))}
          </span>
        )}
      </header>
      <div className="min-h-0 flex-1">{children}</div>
    </section>
  );
}

function Empty({ children }: { children: React.ReactNode }) {
  return <p className="flex items-center gap-2 rounded-md bg-paper px-3 py-2.5 text-sm text-muted">{children}</p>;
}

function BlockSkeleton() {
  return (
    <section className="card min-h-[180px] space-y-3 p-4" aria-hidden>
      <Skeleton className="h-4 w-40" />
      <Skeleton className="h-10 w-full" />
      <Skeleton className="h-10 w-full" />
    </section>
  );
}

const rowClass = "flex items-center gap-3 rounded-md px-2 py-2 hover:bg-black/[0.04]";

/* ---------- Mes événements du jour ---------- */

async function UpcomingEvents() {
  const user = await requireUser();
  const raw = await upcomingAgenda(user.id);
  // Agendas masqués de l'Accueil (lot G).
  const hiddenCals = new Set(user.homeHiddenCalendars ?? []);
  const feed = { ...raw, events: shownEvents(raw, hiddenCals) };
  const now = new Date();
  const day0 = today();
  const tomorrow = addDays(day0, 1);
  // À venir : ce qui reste aujourd'hui, puis le jour ouvré suivant (vendredi → lundi, week-end exclu).
  // Un événement est rangé sous le premier de ces deux jours qu'il touche.
  const touches = (e: { start: Date; end: Date }, d: string) => e.start < dayStart(addDays(d, 1)) && e.end > dayStart(d);
  const dayOf = (e: { start: Date; end: Date }) => (touches(e, day0) ? day0 : touches(e, feed.next) ? feed.next : null);
  const upcoming = feed.events.filter((e) => e.end > now && dayOf(e) !== null);
  const events = upcoming.slice(0, SHOWN);
  const more = upcoming.length - events.length;
  const heading = (d: string) => (d === day0 ? "Aujourd’hui" : d === tomorrow ? "Demain" : dayHeading.format(new Date(`${d}T12:00:00Z`)));
  const groups: { day: string; items: typeof events }[] = [];
  for (const e of events) {
    const d = dayOf(e)!;
    const g = groups.find((x) => x.day === d);
    if (g) g.items.push(e);
    else groups.push({ day: d, items: [e] });
  }
  return (
    <Block title="Mes événements à venir" icon={<CalendarDays size={18} />} href="/agenda" hrefLabel="Agenda" extra={<HomeCalendarsPicker calendars={raw.calendars} hidden={[...hiddenCals]} />}>
      {calendarEnabled() && !feed.google && (
        <div className="mb-2 flex flex-wrap items-center gap-3 rounded-md bg-paper px-3 py-2.5 text-sm text-muted">
          <span className="min-w-0 flex-1">Votre agenda Google n’est pas encore connecté. Connectez-le pour voir vos réunions ici, répondre aux invitations et créer des réunions Meet.</span>
          <SafeForm action={connectGoogleCalendar}>
            <input type="hidden" name="retour" value="/accueil" />
            <button className="btn btn-primary shrink-0">Connecter mon agenda</button>
          </SafeForm>
        </div>
      )}
      {(feed.down || feed.failed.length > 0) && (
        <p role="status" className="mb-2 rounded-md bg-amber-50 px-3 py-2 text-xs text-amber-900">
          {feed.down
            ? `Google ne répond pas : votre agenda n’est peut-être pas à jour.${events.length ? "" : " Vérifiez dans Google Agenda."}`
            : `Non lu pour le moment : ${feed.failed.join(", ")}.`}
        </p>
      )}
      {!feed.connected ? (
        calendarEnabled() ? null : <Empty>Aucun agenda configuré.</Empty>
      ) : events.length === 0 && feed.down ? null : events.length === 0 ? (
        <Empty><CheckCircle2 size={16} className="text-green-700" aria-hidden />Aucun événement aujourd’hui ni {feed.next === tomorrow ? "demain" : dayHeading.format(new Date(`${feed.next}T12:00:00Z`))}.</Empty>
      ) : (
        <div className="space-y-2">
          {groups.map((g) => (
            <div key={g.day}>
              <p className="px-2 pb-0.5 text-[11.5px] font-semibold uppercase tracking-wide text-muted first-letter:uppercase">{heading(g.day)}</p>
              <ul className="space-y-0.5">
                {g.items.map((e) => {
                  const live = !e.allDay && e.start <= now && now < e.end;
                  return (
                    <li key={e.id} className={`${rowClass} ${live ? "bg-navy-50" : ""}`}>
                      <span className="h-9 w-1 shrink-0 rounded-full" style={{ background: e.color }} aria-hidden />
                      <span className="w-[86px] shrink-0 text-[12.5px] tabular-nums text-muted">
                        {e.allDay ? "Journée" : `${hm.format(e.start)} – ${hm.format(e.end)}`}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium">{e.title}</span>
                        {e.location && <span className="block truncate text-xs text-muted">{e.location}</span>}
                      </span>
                      {live && <span className="shrink-0 rounded bg-coral px-1.5 text-[11px] font-semibold text-white">En cours</span>}
                      {e.meetUrl && (
                        <a href={e.meetUrl} target="_blank" rel="noopener noreferrer" className="btn btn-outline shrink-0 px-2 py-1 text-xs" title="Rejoindre la réunion Google Meet">
                          <Video size={14} aria-hidden /> Meet
                        </a>
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
          {more > 0 && <p className="px-2 text-xs text-muted">+ {more} autre{more > 1 ? "s" : ""} événement{more > 1 ? "s" : ""}</p>}
        </div>
      )}
    </Block>
  );
}

/* ---------- Messages non lus (conversations et canaux) ---------- */

async function UnreadMessages() {
  const user = await requireUser();
  const [unreadConv, teams] = await Promise.all([
    unreadByConversation(user.id),
    db.team.findMany({
      where: { memberships: { some: { userId: user.id, hidden: false } } },
      select: { name: true, slug: true, channels: { where: channelVisibleWhere(user.id), select: { id: true, name: true, slug: true, isDefault: true } } },
    }),
  ]);
  const channels = teams.flatMap((t) => t.channels.map((c) => ({ ...c, team: t })));
  const [convs, lastByConv, { states, unread: unreadCh }] = await Promise.all([
    unreadConv.size
      ? db.conversation.findMany({
          where: { id: { in: [...unreadConv.keys()] } },
          orderBy: { lastMessageAt: "desc" },
          take: SHOWN,
          include: {
            members: { include: { user: { select: { id: true, name: true, avatarColor: true } } } },
          },
        })
      : Promise.resolve([]),
    // Une ligne par conversation, sans charger tout l'historique ni ce qui précède l'arrivée de la personne.
    lastMessages([...unreadConv.keys()], user.id, { withDeleted: false }),
    channelSidebarState(user.id, channels.map((c) => c.id), { excludeAck: true }),
  ]);
  const chRows = channels
    .map((c) => ({ ...c, n: unreadCh.get(c.id) ?? 0 }))
    .filter((c) => c.n > 0 && !states.get(c.id)?.hidden)
    .sort((a, b) => b.n - a.n);
  const total = unreadConv.size + chRows.length;
  return (
    <Block title="Messages non lus" icon={<MessageCircle size={18} />} href="/conversations" count={total}>
      {total === 0 ? (
        <Empty><CheckCircle2 size={16} className="text-green-700" aria-hidden />Aucun message non lu.</Empty>
      ) : (
        <ul className="space-y-0.5">
          {convs.map((c) => {
            const last = lastByConv.get(c.id);
            const others = c.members.map((m) => m.user).filter((u) => u.id !== user.id);
            const face = others[0] ?? c.members[0]?.user;
            return (
              <li key={c.id}>
                <Link href={`/conversations/${c.id}`} className={rowClass}>
                  {face ? <Avatar name={c.isGroup && c.title ? c.title : face.name} color={face.avatarColor} id={c.isGroup ? null : face.id} size={32} /> : null}
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold">{conversationTitle(c, user.id)}</span>
                    {/* Pas d'aperçu du message : l'Accueil peut être vu par-dessus l'épaule (confidentialité). */}
                    <span className="block truncate text-xs text-muted">{(() => { const n = unreadConv.get(c.id) ?? 0; return `${n} message${n > 1 ? "s" : ""} non lu${n > 1 ? "s" : ""}`; })()}{c.isGroup && last ? ` · dernier de ${last.author.name.split(" ")[0]}` : ""}</span>
                  </span>
                  {last && <span className="shrink-0 text-[11.5px] text-muted"><LocalTime iso={last.createdAt.toISOString()} mode="list" /></span>}
                  <span className="shrink-0 rounded-full bg-coral px-1.5 text-[11px] font-bold leading-[18px] text-white">{unreadConv.get(c.id)}</span>
                </Link>
              </li>
            );
          })}
          {unreadConv.size > convs.length && <li className="px-2 text-xs text-muted">+ {unreadConv.size - convs.length} autre{unreadConv.size - convs.length > 1 ? "s" : ""} conversation{unreadConv.size - convs.length > 1 ? "s" : ""}</li>}
          {chRows.slice(0, SHOWN).map((c) => (
            <li key={c.id}>
              <Link href={`/t/${c.team.slug}/${c.slug}`} className={rowClass}>
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-navy-50 text-sm font-bold text-navy" aria-hidden>#</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold">{channelLabel(c)}</span>
                  <span className="block truncate text-xs text-muted">{c.team.name}</span>
                </span>
                <span className="shrink-0 rounded-full bg-navy px-1.5 text-[11px] font-bold leading-[18px] text-white">{c.n}</span>
              </Link>
            </li>
          ))}
          {chRows.length > SHOWN && <li className="px-2 text-xs text-muted">+ {chRows.length - SHOWN} {chRows.length - SHOWN > 1 ? "autres canaux" : "autre canal"}</li>}
        </ul>
      )}
    </Block>
  );
}

/* ---------- Tâches qui me sont attribuées ---------- */

async function MyCards() {
  const user = await requireUser();
  const where = { ...myCardsWhere(user.id), dueCompleted: false };
  const [cards, total] = await Promise.all([
    db.taskCard.findMany({
      where,
      orderBy: [{ dueDate: { sort: "asc", nulls: "last" } }, { updatedAt: "desc" }],
      take: SHOWN,
      include: { list: { select: { name: true } }, board: { select: { name: true, project: { select: { name: true, background: true } } } } },
    }),
    db.taskCard.count({ where }),
  ]);
  const now = new Date();
  return (
    <Block title="Tâches qui me sont attribuées" icon={<SquareKanban size={18} />} href="/taches/mes-cartes" count={total}>
      {cards.length === 0 ? (
        <Empty><CheckCircle2 size={16} className="text-green-700" aria-hidden />Aucune carte en cours.</Empty>
      ) : (
        <ul className="space-y-0.5">
          {cards.map((c) => (
            <li key={c.id}>
              <Link href={`/taches/b/${c.boardId}?carte=${c.id}`} className={rowClass}>
                <span className="h-8 w-1.5 shrink-0 rounded-full" style={{ background: projectBackground(c.board.project.background) }} aria-hidden />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium">{c.name}</span>
                  <span className="block truncate text-xs text-muted">{c.board.project.name} › {c.board.name} › {c.list.name}</span>
                </span>
                {c.dueDate && <span className={`shrink-0 text-xs ${DUE[dueState(c.dueDate, c.dueCompleted, now)]}`}>{dueFmt.format(c.dueDate)}</span>}
              </Link>
            </li>
          ))}
          {total > cards.length && <li className="px-2 pt-1 text-xs text-muted">+ {total - cards.length} autre{total - cards.length > 1 ? "s" : ""} carte{total - cards.length > 1 ? "s" : ""}</li>}
        </ul>
      )}
    </Block>
  );
}

/* ---------- @Mentions non lues ---------- */

async function Mentions() {
  const user = await requireUser();
  const items = (await loadActivity(user)).filter((i) => i.kind === "mention" && !i.read);
  return (
    <Block title="@Mentions" icon={<AtSign size={18} />} href="/activite?filtre=mentions" count={items.length}>
      {items.length === 0 ? (
        <Empty>
          {/* « Voir tout » de l'en-tête mène déjà aux mentions précédentes (lot G). */}
          <CheckCircle2 size={16} className="text-green-700" aria-hidden />Pas de mentions non lues.
        </Empty>
      ) : (
        <ul className="space-y-0.5">
          {items.slice(0, SHOWN).map((i) => (
            <li key={i.key}>
              <Link href={`/activite?filtre=mentions&fil=${i.threadId}${i.messageId ? `&m=${i.messageId}` : ""}`} className={rowClass}>
                <Avatar name={i.who.name} color={i.who.avatarColor} id={i.who.id} size={32} presence={false} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm">
                    <b>{i.who.name.split(" ")[0]}</b>
                    <span className="text-muted">{i.via ? ` a mentionné @${i.via}` : " vous a mentionné"} · {i.team} › {i.channel}</span>
                  </span>
                  <span className="block truncate text-xs text-muted">{i.text}</span>
                </span>
                <span className="shrink-0 text-[11.5px] text-muted"><LocalTime iso={i.at.toISOString()} mode="list" /></span>
              </Link>
            </li>
          ))}
          {items.length > SHOWN && <li className="px-2 pt-1 text-xs text-muted">+ {items.length - SHOWN} autre{items.length - SHOWN > 1 ? "s" : ""} mention{items.length - SHOWN > 1 ? "s" : ""}</li>}
        </ul>
      )}
    </Block>
  );
}

/* ---------- Mails non lus (compteur et aperçu Gmail) ---------- */

async function MailBlock() {
  const user = await requireUser();
  const on = gmailEnabled();
  const [n, preview, counterOk] = on ? await Promise.all([mailUnread(user.id), mailPreview(user.id, SHOWN), hasGmailScope(user.id)]) : [null, null, false];
  const gmail = (thread?: string) => `https://mail.google.com/mail/?authuser=${encodeURIComponent(user.email)}#inbox${thread ? `/${thread}` : ""}`;
  return (
    <Block title="Mails non lus" icon={<Mail size={18} />} count={n ?? undefined} href={on && counterOk ? gmail() : undefined} hrefLabel="Ouvrir Gmail" external>
      {!on ? (
        <Empty>Compteur Gmail non activé sur IsoTeams.</Empty>
      ) : counterOk && n === null && mailDown(user.id) ? (
        <Empty>Google ne répond pas pour le moment. Le compteur reviendra tout seul.</Empty>
      ) : !counterOk || n === null ? (
        <Empty>
          Compteur non autorisé. <Link href="/compte#mail" className="font-semibold text-navy underline">Activer le compteur Gmail</Link>
        </Empty>
      ) : (
        <>
          {n === 0 ? (
            <Empty><CheckCircle2 size={16} className="text-green-700" aria-hidden />Boîte de réception à jour.</Empty>
          ) : preview === null ? (
            <div className="flex flex-wrap items-center gap-3 rounded-md bg-paper px-3 py-2.5 text-sm text-muted">
              <span className="min-w-0 flex-1">{n} {n === 1 ? "conversation non lue" : "conversations non lues"}. Pour voir l’expéditeur et l’objet, autorisez l’aperçu (en-têtes seulement, jamais le contenu).</span>
              <SafeForm action={connectMailPreview}>
                <button className="btn btn-primary shrink-0">Autoriser l’aperçu</button>
              </SafeForm>
            </div>
          ) : (
            <ul className="space-y-0.5">
              {preview.map((m) => (
                <li key={m.id}>
                  <a href={gmail(m.threadId)} target="_blank" rel="noopener noreferrer" className={rowClass}>
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-navy-50 text-sm font-bold text-navy" aria-hidden>{m.from.charAt(0).toUpperCase()}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold">{m.from}</span>
                      <span className="block truncate text-xs text-muted">{m.subject}</span>
                    </span>
                    {m.unread > 1 && <span className="shrink-0 rounded-full bg-navy-50 px-1.5 text-[11px] font-semibold text-navy" title={`${m.unread} mails non lus dans cette conversation`}>{m.unread}</span>}
                    {m.date && <span className="shrink-0 text-[11.5px] text-muted"><LocalTime iso={m.date.toISOString()} mode="list" /></span>}
                  </a>
                </li>
              ))}
              {n > preview.length && <li className="px-2 pt-1 text-xs text-muted">+ {n - preview.length} autre{n - preview.length > 1 ? "s" : ""} non lu{n - preview.length > 1 ? "s" : ""}</li>}
            </ul>
          )}
        </>
      )}
    </Block>
  );
}

/* ---------- Mon équipe (présence, lieu de travail, statut ; prénom cliquable pour écrire) ---------- */

async function TeamToday() {
  const me = await requireUser();
  const people = await db.user.findMany({
    where: { active: true },
    orderBy: { name: "asc" },
    select: { id: true, name: true, avatarColor: true, title: true, presence: true, presenceExpiresAt: true, lastSeenAt: true, statusMessage: true, statusExpiresAt: true, workLocation: true, workLocationDay: true },
  });
  const now = new Date();
  const absences = await todayAbsences(people.map((p) => p.id));
  const rows = people
    .map((p) => ({ ...p, state: effectivePresence(p, now.getTime()), status: withAbsence(currentStatus(p, now), absences.get(p.id)) }))
    // Ordre alphabétique (accents ignorés : Aurélie entre Antoine et Benoit).
    .sort((a, b) => a.name.localeCompare(b.name, "fr", { sensitivity: "base" }));
  return (
    <Block title="Mon équipe" icon={<Users size={18} />} href="/absences" hrefLabel="Absences">
      <ul className="gap-x-4 sm:columns-2">
        {rows.map((r) => (
          <li key={r.id} className="flex break-inside-avoid items-center gap-2.5 rounded-md px-2 py-1.5" title={r.title ?? undefined}>
            <Avatar name={r.name} color={r.avatarColor} id={r.id} size={30} card />
            <span className="min-w-0 flex-1">
              {r.id === me.id ? (
                <span className="block truncate text-sm font-medium">{r.name}<span className="font-normal text-muted"> (vous)</span></span>
              ) : (
                <Link href={`/conversations/new?avec=${r.id}`} className="block truncate text-sm font-medium hover:text-navy hover:underline" title={`Envoyer un message à ${r.name}`}>
                  {r.name}
                </Link>
              )}
              <span className="flex items-center gap-1.5 truncate text-xs text-muted">
                <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: PRESENCES[r.state].color }} aria-hidden />
                {PRESENCES[r.state].label}
                {r.status.locationLabel && <span className={`truncate rounded px-1 text-[11px] ${r.status.away ? "bg-amber-50 text-amber-900" : "bg-navy-50 text-navy"}`}>{r.status.locationLabel}</span>}
              </span>
              {r.status.message && <span className="block truncate text-xs italic text-muted">« {r.status.message} »</span>}
            </span>
          </li>
        ))}
      </ul>
    </Block>
  );
}

/* ---------- À lire et confirmer (affiché seulement s'il en reste) ---------- */

async function AcksToConfirm() {
  const user = await requireUser();
  const posts = await pendingAcksFor(user.id, SHOWN);
  if (posts.length === 0) return null;
  return (
    <section className="card mb-4 border-navy/30 p-4" aria-label="À lire et confirmer">
      <header className="mb-2 flex items-center gap-2">
        <ListChecks size={18} className="text-navy" aria-hidden />
        <h2 className="text-[12.5px] font-bold uppercase tracking-wide text-navy">À lire et confirmer</h2>
        <span className="rounded-full bg-coral px-1.5 text-[11px] font-bold leading-[18px] text-white">{posts.length}</span>
      </header>
      <ul className="space-y-0.5">
        {posts.map((p) => (
          <li key={p.id}>
            <Link href={`/t/${p.channel.team.slug}/${p.channel.slug}/fil/${p.id}`} className={rowClass}>
              <Avatar name={p.author.name} color={p.author.avatarColor} id={p.author.id} size={32} />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-semibold">{p.headline || p.subject || plainText(p.body) || "Publication"}</span>
                <span className="block truncate text-xs text-muted">{p.author.name} · {p.channel.team.name} › {channelLabel(p.channel)}</span>
              </span>
              <span className="shrink-0 text-[12.5px] font-semibold text-navy">Lire et confirmer ›</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

/* ---------- Page ---------- */

async function Greeting() {
  const user = await requireUser();
  const hour = Number(new Intl.DateTimeFormat("fr-FR", { timeZone: TZ, hour: "numeric", hourCycle: "h23" }).format(new Date()));
  const hello = hour >= 18 ? "Bonsoir" : "Bonjour";
  return (
    <div className="mb-5 flex items-start gap-3">
      <div className="min-w-0 flex-1">
        <h1 className="font-display text-2xl font-bold text-navy">{hello} {user.name.split(" ")[0]}</h1>
        <p className="text-sm text-muted first-letter:uppercase">{fmtDayLong.format(new Date())}</p>
      </div>
      <HomeCustomize layout={normalizeHomeLayout(user.homeLayout)} />
    </div>
  );
}

/* ---------- Blocs, dans l'ordre choisi par la personne (« Personnaliser l'Accueil », lot L2) ---------- */

const BLOCKS: Record<HomeBlockId, () => Promise<React.ReactNode>> = {
  evenements: UpcomingEvents,
  messages: UnreadMessages,
  taches: MyCards,
  mentions: Mentions,
  mails: MailBlock,
  equipe: TeamToday,
};

async function HomeBlocks() {
  const user = await requireUser();
  const shown = visibleHomeBlocks(normalizeHomeLayout(user.homeLayout));
  if (!shown.length) {
    return <p className="card p-6 text-center text-sm text-muted">Tous les blocs sont masqués. Rouvrez « … » puis « Personnaliser l’Accueil » pour en afficher.</p>;
  }
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-2">
      {shown.map((id) => {
        const Block = BLOCKS[id];
        return <Suspense key={id} fallback={<BlockSkeleton />}><Block /></Suspense>;
      })}
    </div>
  );
}

export default function Accueil() {
  return (
    <div className="min-h-0 flex-1 overflow-y-auto bg-paper">
      <div className="mx-auto w-full max-w-6xl p-4 sm:p-6">
        <Suspense fallback={<Skeleton className="mb-5 h-12 w-64" />}>
          <Greeting />
        </Suspense>
        <Suspense fallback={null}>
          <AcksToConfirm />
        </Suspense>
        <Suspense fallback={<div className="grid gap-4 lg:grid-cols-2"><BlockSkeleton /><BlockSkeleton /><BlockSkeleton /><BlockSkeleton /></div>}>
          <HomeBlocks />
        </Suspense>
      </div>
    </div>
  );
}
