import Link from "next/link";
import { Suspense } from "react";
import { requireUser } from "@/lib/session";
import { EmptyState, PageSkeleton } from "@/components/ui";
import { calendarEnabled, calendarWriteEnabled, CalendarAuthError, hasCalendarWrite, loadCalendar, type CalendarEvent } from "@/lib/google-calendar";
import { db } from "@/lib/db";
import { connectGoogleCalendar, disconnectGoogleCalendar } from "@/lib/calendar-actions";
import {
  addDays,
  dayStart,
  dedupeEvents,
  eventsOfDay,
  fmtDayLong,
  fmtDayNum,
  fmtMonthYear,
  fmtTime,
  fmtWeekday,
  hourRange,
  isDay,
  layoutDay,
  monthGrid,
  noonOf,
  periodTitle,
  shift,
  today,
  viewDays,
  VIEWS,
  whenText,
  type AgendaView,
} from "@/lib/agenda";
import { UserError } from "@/lib/user-error";
import { AddCalendar, AgendaRefresh, EventDetails, NewMeetingButton, NowLine } from "@/components/client/agenda";
import { ConfirmAction, SafeForm } from "@/components/client/forms";
import { HOLIDAYS_FR, ICS_COLORS, loadSubscriptions, type SubscriptionInfo } from "@/lib/ics-subscriptions";
import { removeCalendarSubscription } from "@/lib/ics-actions";

export const metadata = { title: "Agenda" };

const PX = 0.8; // pixels par minute (48 px par heure)

function href(day: string, view: AgendaView) {
  return `/agenda?d=${day}&vue=${view}`;
}

/** Fond teinté à partir de la couleur de l'agenda Google (#rrggbb). */
function tint(color: string) {
  return /^#[0-9a-f]{6}$/i.test(color) ? `${color}26` : "#e9edf4";
}

/** Données d'un événement pour la fenêtre de détails (lot C6). */
function info(e: CalendarEvent) {
  return {
    title: e.title,
    when: whenText(e),
    location: e.location,
    meetUrl: e.meetUrl,
    htmlLink: e.htmlLink,
    calendarId: e.calendarId,
    eventId: e.eventId,
    myResponse: e.myResponse,
    canRespond: e.canRespond,
  };
}

function EventBox({ e, style, writeOk = false }: { e: CalendarEvent; style?: React.CSSProperties; writeOk?: boolean }) {
  const label = `${e.title}, ${e.allDay ? "toute la journée" : `${fmtTime.format(e.start)} – ${fmtTime.format(e.end)}`}${e.location ? `, ${e.location}` : ""}`;
  const inner = (
    <>
      <b className="block truncate text-[12.5px] font-semibold">{e.title}</b>
      {!e.allDay && (
        <span className="block truncate">
          {fmtTime.format(e.start)} – {fmtTime.format(e.end)}
          {e.location ? ` · ${e.location}` : ""}
        </span>
      )}
    </>
  );
  const meet = e.meetUrl && (
    <a href={e.meetUrl} target="_blank" rel="noopener noreferrer" className="absolute right-1 top-1 rounded bg-navy px-1.5 py-px text-[10.5px] font-semibold text-white hover:bg-navy-600" aria-label={`Rejoindre ${e.title} sur Google Meet`}>
      Meet
    </a>
  );
  return (
    <div
      data-event
      className={`group absolute overflow-hidden rounded-[5px] border-l-[3px] py-1 pl-1.5 text-[11.5px] leading-tight text-text ${e.meetUrl ? "pr-11" : "pr-1.5"}`}
      style={{ ...style, borderLeftColor: e.color, background: e.canRespond && e.myResponse === "needsAction" ? "transparent" : tint(e.color), ...(e.canRespond && e.myResponse === "needsAction" ? { outline: `1px dashed ${e.color}` } : {}) }}
      title={label}
    >
      <EventDetails e={info(e)} writeOk={writeOk} className="block w-full text-left hover:underline">
        {inner}
        {e.canRespond && e.myResponse === "needsAction" && <span className="sr-only">(invitation en attente de réponse)</span>}
      </EventDetails>
      {meet}
    </div>
  );
}

function MiniMonth({ day, view, days }: { day: string; view: AgendaView; days: string[] }) {
  const t = today();
  const shown = new Set(days);
  return (
    <div>
      <div className="mb-1 flex items-center justify-between px-1">
        <span className="text-sm font-semibold capitalize">{fmtMonthYear.format(noonOf(day))}</span>
        <span className="flex">
          <Link href={href(addDays(`${day.slice(0, 7)}-01`, -1), view)} className="rounded px-1.5 text-muted hover:bg-black/5" aria-label="Mois précédent">‹</Link>
          <Link href={href(addDays(`${day.slice(0, 7)}-28`, 7), view)} className="rounded px-1.5 text-muted hover:bg-black/5" aria-label="Mois suivant">›</Link>
        </span>
      </div>
      <table className="w-full table-fixed text-center text-[11.5px]">
        <thead>
          <tr className="text-muted">{["L", "M", "M", "J", "V", "S", "D"].map((d, i) => <th key={i} className="py-1 font-semibold">{d}</th>)}</tr>
        </thead>
        <tbody>
          {monthGrid(day).map((w) => (
            <tr key={w[0]}>
              {w.map((d) => (
                <td key={d} className="p-0.5">
                  <Link
                    href={href(d, view)}
                    className={`block rounded-full py-1 ${d === t ? "bg-navy font-semibold text-white" : shown.has(d) ? "bg-navy-50 text-navy" : d.slice(0, 7) !== day.slice(0, 7) ? "text-muted hover:bg-black/5" : "hover:bg-black/5"}`}
                    aria-current={d === day ? "date" : undefined}
                  >
                    {Number(d.slice(8))}
                  </Link>
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Header({ day, view, days, syncedAt }: { day: string; view: AgendaView; days: string[]; syncedAt?: string }) {
  return (
    <div className="flex flex-wrap items-center gap-2 border-b border-line bg-white px-4 py-2.5">
      <Link href={href(today(), view)} className="btn btn-outline">Aujourd’hui</Link>
      <span className="flex">
        <Link href={href(shift(day, view, -1), view)} className="btn btn-ghost px-2" aria-label="Période précédente">‹</Link>
        <Link href={href(shift(day, view, 1), view)} className="btn btn-ghost px-2" aria-label="Période suivante">›</Link>
      </span>
      <h1 className="font-display text-base font-semibold text-navy first-letter:uppercase sm:text-lg">{view === "mois" ? fmtMonthYear.format(noonOf(day)) : periodTitle(days)}</h1>
      <nav className="flex gap-0.5 sm:ml-3" aria-label="Vue">
        {VIEWS.map(([v, l]) => (
          <Link key={v} href={href(day, v)} aria-current={v === view ? "page" : undefined} className={`rounded-md px-2.5 py-1 text-[13px] ${v === view ? "bg-navy-50 font-semibold text-navy" : "text-muted hover:bg-black/5"}`}>
            {l}
          </Link>
        ))}
      </nav>
      <span className="ml-auto flex items-center gap-3">
        {syncedAt && <AgendaRefresh syncedAt={syncedAt} />}
        <span className="hidden sm:block">
          <a href="https://calendar.google.com/" target="_blank" rel="noopener noreferrer" className="btn btn-outline">
            Ouvrir dans Google Agenda ↗
          </a>
        </span>
      </span>
    </div>
  );
}

/** Vue mois (lot C5) : 3 événements par jour puis « +N autres » ; le numéro du jour ouvre la vue jour. */
function MonthView({ day, days, events, writeOk }: { day: string; days: string[]; events: CalendarEvent[]; writeOk: boolean }) {
  const t = today();
  const month = day.slice(0, 7);
  const weeks = Array.from({ length: days.length / 7 }, (_, i) => days.slice(i * 7, i * 7 + 7));
  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-auto bg-white">
      <div className="grid min-w-[640px] grid-cols-7 border-b border-line text-center text-xs text-muted">
        {["lun.", "mar.", "mer.", "jeu.", "ven.", "sam.", "dim."].map((d) => <div key={d} className="py-1.5">{d}</div>)}
      </div>
      <div className="grid min-h-[520px] min-w-[640px] flex-1 grid-cols-7" style={{ gridTemplateRows: `repeat(${weeks.length}, minmax(96px, 1fr))` }}>
        {days.map((d) => {
          const list = eventsOfDay(events, d);
          const out = d.slice(0, 7) !== month;
          return (
            <div key={d} className={`min-w-0 border-b border-r border-line p-1 ${out ? "bg-paper/60" : ""}`}>
              <Link
                href={href(d, "jour")}
                className={`mb-0.5 inline-flex h-6 min-w-6 items-center justify-center rounded-full px-1 text-xs hover:bg-black/5 ${d === t ? "bg-navy font-semibold text-white hover:bg-navy" : out ? "text-muted" : "font-semibold"}`}
                aria-label={`Voir le ${fmtDayLong.format(noonOf(d))}`}
              >
                {Number(d.slice(8))}
              </Link>
              <ul className="space-y-0.5">
                {list.slice(0, 3).map((e) => (
                  <li key={e.id}>
                    {(() => {
                      const text = `${e.allDay ? "" : `${fmtTime.format(e.start)} `}${e.title}`;
                      const cls = "block truncate rounded px-1 text-[11.5px] leading-5";
                      const style = e.allDay ? { background: tint(e.color), borderLeft: `3px solid ${e.color}` } : undefined;
                      const dot = !e.allDay && <span className="mr-1 inline-block h-2 w-2 rounded-full align-middle" style={{ background: e.color }} aria-hidden="true" />;
                      return (
                        <EventDetails e={info(e)} writeOk={writeOk} className={`${cls} w-full text-left hover:bg-black/5`}>
                          <span style={style} title={text} className="block truncate">{dot}{text}</span>
                        </EventDetails>
                      );
                    })()}
                  </li>
                ))}
              </ul>
              {list.length > 3 && (
                <Link href={href(d, "jour")} className="mt-0.5 block px-1 text-[11.5px] font-semibold text-navy hover:underline">
                  +{list.length - 3} autre{list.length - 3 > 1 ? "s" : ""}
                </Link>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function Grid({ days, events, writeOk }: { days: string[]; events: CalendarEvent[]; writeOk: boolean }) {
  const t = today();
  const timed = events.filter((e) => !e.allDay);
  const placedByDay = days.map((d) => layoutDay(timed, d));
  const [first, last] = hourRange(placedByDay.flat());
  const hours = Array.from({ length: last - first }, (_, i) => first + i);
  const allDay = days.map((d) => {
    const from = dayStart(d).getTime();
    const to = dayStart(addDays(d, 1)).getTime();
    return events.filter((e) => e.allDay && e.start.getTime() < to && e.end.getTime() > from);
  });
  const cols = { gridTemplateColumns: `52px repeat(${days.length}, minmax(0, 1fr))` };
  return (
    <div className="min-h-0 flex-1 overflow-auto bg-white">
      <div className={days.length > 1 ? "min-w-[640px]" : ""}>
        <div className="sticky top-0 z-20 grid border-b border-line bg-white" style={cols}>
          <div />
          {days.map((d) => (
            <div key={d} className="py-1.5 text-center text-xs text-muted">
              <span className="capitalize">{fmtWeekday.format(noonOf(d))}</span>
              <b className={`mx-auto mt-0.5 block h-8 w-8 rounded-full font-display text-lg leading-8 ${d === t ? "bg-navy text-white" : "text-text"}`}>{fmtDayNum.format(noonOf(d))}</b>
            </div>
          ))}
        </div>
        {allDay.some((a) => a.length) && (
          <div className="grid border-b border-line" style={cols}>
            <div className="py-1 pr-1.5 text-right text-[10.5px] text-muted">Journée</div>
            {allDay.map((list, i) => (
              <div key={days[i]} className="space-y-0.5 border-l border-line p-0.5">
                {list.map((e) => (
                  <div key={e.id} className="relative h-[20px]">
                    <EventBox e={e} writeOk={writeOk} style={{ inset: 0, paddingTop: 2 }} />
                  </div>
                ))}
              </div>
            ))}
          </div>
        )}
        <div className="grid pt-2" style={cols}>
          <div>
            {hours.map((h) => (
              <div key={h} className="relative h-[48px] pr-1.5 text-right text-[10.5px] text-muted">
                <span className="relative -top-2">{String(h).padStart(2, "0")}:00</span>
              </div>
            ))}
          </div>
          {days.map((d, i) => (
            <div
              key={d}
              className="relative border-l border-line"
              style={{ height: hours.length * 48, background: "repeating-linear-gradient(to bottom, transparent 0 47px, var(--color-line) 47px 48px)" }}
            >
              {placedByDay[i].map((e) => (
                <EventBox
                  key={e.id}
                  e={e}
                  writeOk={writeOk}
                  style={{
                    top: (e.top - first * 60) * PX + 1,
                    height: Math.max(e.height * PX - 2, 18),
                    left: `calc(${(e.col / e.cols) * 100}% + 2px)`,
                    width: `calc(${100 / e.cols}% - 5px)`,
                  }}
                />
              ))}
              {d === t && <NowLine day={d} firstHour={first} pxPerMin={PX} />}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

async function Agenda({ searchParams }: { searchParams: PageProps<"/agenda">["searchParams"] }) {
  const sp = await searchParams;
  const user = await requireUser();
  const day = isDay(sp.d) ? sp.d : today();
  const view: AgendaView = VIEWS.some(([v]) => v === sp.vue) ? (sp.vue as AgendaView) : "mois"; // vue Mois par défaut (ancienne « Semaine de travail » supprimée)
  const days = viewDays(day, view);

  const from = dayStart(days[0]);
  const to = dayStart(addDays(days[days.length - 1], 1));
  const googleOn = calendarEnabled();
  let data: Awaited<ReturnType<typeof loadCalendar>> = null;
  let error: string | null = null;
  // Droit d'écriture lu avec les événements (audit React du 23/12/2026).
  const [ics, , writeGranted] = await Promise.all([
    loadSubscriptions(user.id, from, to).catch((e) => {
      console.error("[agenda:ics]", e);
      return { events: [], subscriptions: [] as SubscriptionInfo[] };
    }),
    googleOn
      ? loadCalendar(user.id, from, to).then(
          (d) => {
            data = d;
          },
          (e) => {
            if (!(e instanceof CalendarAuthError)) error = e instanceof UserError ? e.message : "Agenda indisponible pour le moment. Réessayez dans quelques minutes.";
          },
        )
      : null,
    calendarWriteEnabled() && googleOn ? hasCalendarWrite(user.id) : false,
  ]);
  const google = data as Awaited<ReturnType<typeof loadCalendar>>;

  // Actions de l'agenda : dans la colonne de gauche sur ordinateur, sous « Options » au téléphone (audit du 28/12/2026).
  const absenceLink = (
    <Link href="/absences" className="flex items-center gap-2 rounded-md px-2 py-1.5 text-[13px] font-semibold text-navy hover:bg-black/[0.04]">
      <span aria-hidden>🌴</span> Indiquer une absence
    </Link>
  );
  const addedCalendars = (
    <section>
      <h3 className="mb-1 px-1 text-[11px] font-semibold uppercase tracking-wide text-muted">Calendriers ajoutés</h3>
      {ics.subscriptions.length > 0 && (
        <ul className="mb-2 space-y-1 px-1 text-[13px]">
          {ics.subscriptions.map((c) => (
            <li key={c.id} className="group flex items-center gap-2">
              <span className="h-3 w-3 shrink-0 rounded-[3px]" style={{ background: c.color }} aria-hidden="true" />
              <span className="min-w-0 flex-1 truncate" title={c.error ? `Dernière lecture en erreur : ${c.error}` : undefined}>
                {c.name}
                {c.shared && <span className="text-xs text-muted"> · pour tous</span>}
                {c.error && <span className="text-xs text-red-700"> ⚠</span>}
              </span>
              {(c.mine || (c.shared && user.role === "ADMIN")) && (
                <ConfirmAction action={removeCalendarSubscription.bind(null, c.id)} confirmText={c.shared ? `Retirer « ${c.name} » pour tout le monde ?` : `Retirer « ${c.name} » ?`} className="shrink-0 rounded px-1 text-xs text-muted hover:bg-black/5 hover:text-text">
                  Retirer
                </ConfirmAction>
              )}
            </li>
          ))}
        </ul>
      )}
      <AddCalendar colors={ICS_COLORS} isAdmin={user.role === "ADMIN"} holidays={null} />
      {user.role === "ADMIN" && !ics.subscriptions.some((c) => c.shared && c.name === HOLIDAYS_FR.name) && (
        <div className="mt-1">
          <AddCalendar colors={ICS_COLORS} isAdmin holidays={HOLIDAYS_FR} label="+ Jours fériés France pour tout le monde" />
        </div>
      )}
    </section>
  );
  const googleLink = google ? (
    <SafeForm action={disconnectGoogleCalendar} className="mt-auto px-1">
      <button className="text-xs text-muted underline hover:text-text">Déconnecter mon agenda Google</button>
    </SafeForm>
  ) : googleOn && !error ? (
    <SafeForm action={connectGoogleCalendar} className="mt-auto px-1">
      <button className="text-xs text-navy underline">Connecter mon agenda Google</button>
    </SafeForm>
  ) : null;

  // Ni agenda Google ni calendrier ICS : écran d'accueil (connexion Google si elle est possible, ajout d'un calendrier sinon).
  if (!google && !error && ics.subscriptions.length === 0) {
    return (
      <div id="agenda" className="mx-auto w-full max-w-2xl space-y-4 p-4 sm:p-8">
        <h1 className="screen-title">Agenda</h1>
        {googleOn ? (
          <EmptyState
            title="Connectez votre agenda Google"
            action={
              <SafeForm action={connectGoogleCalendar}>
                <button className="btn btn-primary">Connecter mon agenda Google</button>
              </SafeForm>
            }
          >
            IsoTeams affiche votre agenda Google en lecture seule. Google vous demandera une seule fois l’autorisation de consulter vos agendas.
            Pour créer ou modifier un événement, vous continuerez d’utiliser Google Agenda.
          </EmptyState>
        ) : (
          <EmptyState title="Agenda Google non activé">
            L’affichage de l’agenda Google n’est pas encore activé sur IsoTeams. Vous pouvez déjà ajouter un calendrier par son adresse ICS (jours fériés, calendrier partagé).
          </EmptyState>
        )}
        <div className="mx-auto max-w-sm">
          <AddCalendar colors={ICS_COLORS} isAdmin={user.role === "ADMIN"} holidays={null} />
        </div>
      </div>
    );
  }
  const events = dedupeEvents([...(google?.events ?? []), ...ics.events].sort((a, b) => a.start.getTime() - b.start.getTime()));
  // Agenda en écriture (lot C6) : activé sur le serveur et accordé par la personne.
  const writeOn = calendarWriteEnabled() && !!google;
  const writeOk = writeOn && writeGranted;
  const people = writeOk ? await db.user.findMany({ where: { active: true, id: { not: user.id } }, select: { id: true, name: true }, orderBy: { name: "asc" } }) : [];
  const preselected = typeof sp.avec === "string" ? sp.avec.split(",").slice(0, 50) : [];

  const now = new Date();
  const upcoming = events.filter((e) => !e.allDay && e.end > now && e.start.getTime() < now.getTime() + 36 * 3600_000).slice(0, 3);

  return (
    <div id="agenda" className="flex min-h-0 flex-1">
      <aside className="hidden w-[250px] shrink-0 flex-col gap-4 overflow-y-auto border-r border-line bg-panel p-3 lg:flex">
        <h2 className="screen-title px-1">Agenda</h2>
        <MiniMonth day={day} view={view} days={days} />
        {absenceLink}
        {upcoming.length > 0 && (
          <section>
            <h3 className="mb-1 px-1 text-[11px] font-semibold uppercase tracking-wide text-muted">À venir</h3>
            <ul className="space-y-1.5">
              {upcoming.map((e) => (
                <li key={e.id} className="rounded-md border border-line bg-white p-2 text-[13px]">
                  <span className="block text-xs text-muted">
                    {e.start <= now ? "En cours" : e.start.getTime() - now.getTime() < 3600_000 ? `Dans ${Math.max(1, Math.round((e.start.getTime() - now.getTime()) / 60_000))} min` : fmtWeekday.format(e.start)} · {fmtTime.format(e.start)}
                  </span>
                  <b className="block truncate font-semibold">{e.title}</b>
                  {e.meetUrl && (
                    <a href={e.meetUrl} target="_blank" rel="noopener noreferrer" className="mt-1 inline-block rounded bg-navy px-2 py-0.5 text-[11px] font-semibold text-white">
                      Rejoindre Meet
                    </a>
                  )}
                </li>
              ))}
            </ul>
          </section>
        )}
        {google && (
          <section>
            <h3 className="mb-1 px-1 text-[11px] font-semibold uppercase tracking-wide text-muted">Agendas Google</h3>
            <ul className="space-y-1 px-1 text-[13px]">
              {google.calendars.map((c) => (
                <li key={c.id} className="flex items-center gap-2">
                  <span className="h-3 w-3 shrink-0 rounded-[3px]" style={{ background: c.color }} aria-hidden="true" />
                  <span className="truncate">{c.name}</span>
                </li>
              ))}
            </ul>
            <p className="mt-1 px-1 text-xs text-muted">Lecture seule. Les agendas affichés sont ceux cochés dans Google Agenda.</p>
          </section>
        )}
        {addedCalendars}
        {googleLink}
      </aside>
      <section className="flex min-w-0 flex-1 flex-col">
        <Header day={day} view={view} days={days} syncedAt={now.toISOString()} />
        <details className="border-b border-line bg-panel px-4 py-1.5 lg:hidden">
          <summary className="cursor-pointer py-1 text-[13px] font-semibold text-navy">Options de l’agenda</summary>
          <div className="space-y-3 pb-3 pt-1">
            {absenceLink}
            {addedCalendars}
            {googleLink}
          </div>
        </details>
        {!!google?.failed.length && (
          <p role="status" className="border-b border-line bg-amber-50 px-4 py-2 text-sm text-amber-900">
            Agenda{google.failed.length > 1 ? "s" : ""} non lu{google.failed.length > 1 ? "s" : ""} pour le moment : {google.failed.join(", ")}. Les autres sont à jour.
          </p>
        )}
        {error && ics.events.length > 0 && (
          <p role="status" className="border-b border-line bg-amber-50 px-4 py-2 text-sm text-amber-900">Agenda Google indisponible : seuls les calendriers ajoutés sont affichés. {error}</p>
        )}
        {writeOn && !writeOk && (
          <SafeForm action={connectGoogleCalendar} className="flex flex-wrap items-center gap-2 border-b border-line bg-navy-50 px-4 py-2 text-sm">
            <span className="flex-1">Répondez aux invitations et créez des réunions Google Meet depuis IsoTeams : Google vous demandera une nouvelle autorisation.</span>
            <button className="btn btn-primary h-8 px-3 text-sm">Autoriser</button>
          </SafeForm>
        )}
        {writeOk && (
          <div className="flex justify-end border-b border-line px-4 py-2">
            <NewMeetingButton people={people} initialOpen={sp.nouvelle === "1"} preselected={preselected} defaultDay={day < today() ? today() : day} />
          </div>
        )}
        {error && !ics.events.length ? (
          <div className="p-6">
            <EmptyState title="Agenda indisponible" action={<Link href={href(day, view)} className="btn btn-outline">Réessayer</Link>}>
              {error}
            </EmptyState>
          </div>
        ) : (
          view === "mois" ? <MonthView day={day} days={days} events={events} writeOk={writeOk} /> : <Grid days={days} events={events} writeOk={writeOk} />
        )}
      </section>
    </div>
  );
}

export default function AgendaPage(props: PageProps<"/agenda">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Agenda searchParams={props.searchParams} />
    </Suspense>
  );
}
