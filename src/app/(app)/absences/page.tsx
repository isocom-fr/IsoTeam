import { Suspense } from "react";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { parisDay } from "@/lib/status";
import { ABSENCE_KINDS, absenceLabel, isAbsenceKind } from "@/lib/absence-rules";
import { addAbsence, deleteAbsence } from "@/lib/absence-actions";
import { ActionForm, ConfirmAction, SubmitButton } from "@/components/client/forms";
import { PageSkeleton } from "@/components/ui";

export const metadata = { title: "Absences" };

async function Absences() {
  const user = await requireUser();
  const today = parisDay();
  const isAdmin = user.role === "ADMIN";
  const [people, mine, all] = await Promise.all([
    isAdmin ? db.user.findMany({ where: { active: true }, orderBy: { name: "asc" }, select: { id: true, name: true } }) : Promise.resolve([]),
    db.absence.findMany({ where: { userId: user.id, endDay: { gte: today } }, orderBy: { startDay: "asc" } }),
    // Administrateur : il voit et peut supprimer les périodes à venir de tout le monde.
    isAdmin ? db.absence.findMany({ where: { endDay: { gte: today }, userId: { not: user.id }, user: { active: true } }, orderBy: { startDay: "asc" }, include: { user: { select: { name: true } } } }) : Promise.resolve([]),
  ]);

  return (
    <div className="min-h-0 flex-1 overflow-y-auto bg-paper">
      <div className="mx-auto w-full max-w-6xl space-y-4 p-4 sm:p-6">
        <h1 className="font-display text-2xl font-bold text-navy">Absences</h1>
        <p className="text-sm text-muted">Indiquez ici une période d’absence pour que vos collègues le voient dans IsoTeams. Les congés se posent toujours dans l’outil RH habituel.</p>

        <section className="card space-y-4 p-5">
          <h2 className="font-semibold">Indiquer une période</h2>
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

      </div>
    </div>
  );
}

export default function Page() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Absences />
    </Suspense>
  );
}
