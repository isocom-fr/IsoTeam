import Link from "next/link";
import { Suspense } from "react";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { parisDay } from "@/lib/status";
import { addDays, mondayOf } from "@/lib/agenda";
import { absencesBetween } from "@/lib/absences";
import { ABSENCE_KINDS, absenceLabel, covers, isAbsenceKind, isDayString } from "@/lib/absence-rules";
import { addAbsence, deleteAbsence } from "@/lib/absence-actions";
import { ActionForm, ConfirmAction, SubmitButton } from "@/components/client/forms";
import { Avatar, PageSkeleton } from "@/components/ui";

export const metadata = { title: "Absences et télétravail" };

const WEEKS = 4;
const dayNum = (d: string) => Number(d.slice(8, 10));
const weekday = new Intl.DateTimeFormat("fr-FR", { timeZone: "UTC", weekday: "narrow" });
const monthFmt = new Intl.DateTimeFormat("fr-FR", { timeZone: "UTC", day: "numeric", month: "long" });
const isWeekend = (d: string) => [0, 6].includes(new Date(`${d}T12:00:00Z`).getUTCDay());

async function Absences({ searchParams }: { searchParams: Promise<{ debut?: string }> }) {
  const user = await requireUser();
  const sp = await searchParams;
  const today = parisDay();
  const start = mondayOf(isDayString(sp.debut) ? sp.debut : today);
  const days = Array.from({ length: WEEKS * 7 }, (_, i) => addDays(start, i));
  const end = days[days.length - 1];
  const [people, rows, mine] = await Promise.all([
    db.user.findMany({ where: { active: true }, orderBy: { name: "asc" }, select: { id: true, name: true, avatarColor: true } }),
    absencesBetween(start, end),
    db.absence.findMany({ where: { userId: user.id, endDay: { gte: today } }, orderBy: { startDay: "asc" } }),
  ]);
  const isAdmin = user.role === "ADMIN";
  // Administrateur : il voit et peut supprimer les périodes à venir de tout le monde.
  const all = isAdmin ? await db.absence.findMany({ where: { endDay: { gte: today }, userId: { not: user.id }, user: { active: true } }, orderBy: { startDay: "asc" }, include: { user: { select: { name: true } } } }) : [];
  const byUser = new Map<string, typeof rows>();
  for (const r of rows) byUser.set(r.userId, [...(byUser.get(r.userId) ?? []), r]);
  const cell = (userId: string, day: string) => {
    const list = (byUser.get(userId) ?? []).filter((a) => covers(a, day));
    return list.find((a) => a.kind !== "teletravail") ?? list[0];
  };

  return (
    <div className="min-h-0 flex-1 overflow-y-auto bg-paper">
      <div className="mx-auto w-full max-w-6xl space-y-4 p-4 sm:p-6">
        <h1 className="font-display text-2xl font-bold text-navy">Absences et télétravail</h1>

        <section className="card space-y-4 p-5">
          <h2 className="font-semibold">Ajouter une période</h2>
          <ActionForm action={addAbsence} resetOnOk className="grid gap-3 sm:grid-cols-[1fr_1fr_1fr] lg:grid-cols-[repeat(4,1fr)_auto] lg:items-end">
            {isAdmin && (
              <div>
                <label className="label" htmlFor="abs-user">Personne</label>
                <select id="abs-user" name="userId" className="input" defaultValue={user.id}>
                  {people.map((p) => <option key={p.id} value={p.id}>{p.id === user.id ? `${p.name} (vous)` : p.name}</option>)}
                </select>
              </div>
            )}
            <div>
              <label className="label" htmlFor="abs-kind">Type</label>
              <select id="abs-kind" name="kind" className="input" defaultValue="conges">
                {Object.entries(ABSENCE_KINDS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
              </select>
            </div>
            <div>
              <label className="label" htmlFor="abs-start">Du</label>
              <input id="abs-start" name="startDay" type="date" required min={today} defaultValue={today} className="input" />
            </div>
            <div>
              <label className="label" htmlFor="abs-end">Au (inclus)</label>
              <input id="abs-end" name="endDay" type="date" min={today} className="input" />
            </div>
            <div className={isAdmin ? "sm:col-span-3 lg:col-span-4" : "sm:col-span-3 lg:col-span-3"}>
              <label className="label" htmlFor="abs-msg">Message pour qui vous écrit (facultatif)</label>
              <input id="abs-msg" name="message" maxLength={300} className="input" placeholder="Ex. : de retour le 5 janvier, pour une urgence voir Antoine." />
            </div>
            <SubmitButton className="btn btn-primary" pendingText="Enregistrement…">Enregistrer</SubmitButton>
          </ActionForm>
          <p className="text-xs text-muted">Pendant une absence, votre statut l’indique dans « Mon équipe », sur votre carte de profil et dans vos conversations, avec votre message. Le télétravail affiche « À distance ».</p>

          {(mine.length > 0 || all.length > 0) && (
            <div className="border-t border-line pt-3">
              <h3 className="mb-2 text-sm font-semibold">Périodes à venir</h3>
              <ul className="divide-y divide-line">
                {[...mine.map((a) => ({ ...a, who: "Vous" })), ...all.map((a) => ({ ...a, who: a.user.name }))].map((a) => (
                  <li key={a.id} className="flex flex-wrap items-center gap-3 py-2 text-sm">
                    <span className="h-3 w-3 shrink-0 rounded-sm" style={{ background: isAbsenceKind(a.kind) ? ABSENCE_KINDS[a.kind].color : "#888" }} aria-hidden />
                    <span className="font-medium">{a.who}</span>
                    <span>{absenceLabel(a, today)}</span>
                    {a.message && <span className="min-w-0 flex-1 truncate italic text-muted">« {a.message} »</span>}
                    <ConfirmAction action={deleteAbsence.bind(null, a.id)} confirmText="Supprimer cette période ?" className="ml-auto text-xs font-semibold text-red-700 hover:underline">Supprimer</ConfirmAction>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>

        <section className="card p-5">
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <h2 className="font-semibold">Planning de l’équipe</h2>
            <span className="text-sm text-muted">du {monthFmt.format(new Date(`${start}T12:00:00Z`))} au {monthFmt.format(new Date(`${end}T12:00:00Z`))}</span>
            <span className="ml-auto flex gap-1">
              <Link href={`/absences?debut=${addDays(start, -WEEKS * 7)}`} className="btn btn-outline px-2 py-1" aria-label="Période précédente">‹</Link>
              <Link href="/absences" className="btn btn-outline px-2 py-1">Aujourd’hui</Link>
              <Link href={`/absences?debut=${addDays(start, WEEKS * 7)}`} className="btn btn-outline px-2 py-1" aria-label="Période suivante">›</Link>
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full border-separate border-spacing-0 text-xs">
              <thead>
                <tr>
                  <th className="sticky left-0 z-10 min-w-[150px] bg-card text-left font-normal" />
                  {days.map((d) => (
                    <th key={d} className={`min-w-[26px] px-0.5 pb-1 text-center font-normal ${isWeekend(d) ? "text-muted/60" : "text-muted"} ${d === today ? "font-bold text-navy" : ""}`}>
                      <span className="block uppercase">{weekday.format(new Date(`${d}T12:00:00Z`))}</span>
                      <span className="block">{dayNum(d)}</span>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {people.map((p) => (
                  <tr key={p.id}>
                    <td className="sticky left-0 z-10 bg-card py-1 pr-2">
                      <span className="flex items-center gap-2">
                        <Avatar id={p.id} name={p.name} color={p.avatarColor} size={22} card />
                        <span className="truncate text-[13px]">{p.name}</span>
                      </span>
                    </td>
                    {days.map((d) => {
                      const a = cell(p.id, d);
                      const color = a && isAbsenceKind(a.kind) ? ABSENCE_KINDS[a.kind].color : undefined;
                      return (
                        <td key={d} className={`h-7 border-b border-line/60 p-0.5 ${isWeekend(d) ? "bg-paper" : ""} ${d === today ? "bg-navy-50" : ""}`}>
                          {a && <span className="block h-5 rounded-sm" style={{ background: color }} title={`${p.name} : ${absenceLabel(a, today)}${a.message ? ` · ${a.message}` : ""}`} />}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-3 flex flex-wrap gap-3 text-xs text-muted">
            {Object.values(ABSENCE_KINDS).map((k) => (
              <span key={k.label} className="flex items-center gap-1.5"><span className="h-3 w-3 rounded-sm" style={{ background: k.color }} aria-hidden />{k.label}</span>
            ))}
          </p>
        </section>
      </div>
    </div>
  );
}

export default function Page(props: { searchParams: Promise<{ debut?: string }> }) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Absences {...props} />
    </Suspense>
  );
}
