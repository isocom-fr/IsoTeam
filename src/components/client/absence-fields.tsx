"use client";

import { useState } from "react";
import { ABSENCE_KINDS } from "@/lib/absence-rules";

/**
 * Champs de saisie d'une absence (lot F) : type, motif libre quand « Autre » est choisi,
 * dates, et plage horaire proposée quand l'absence tient sur une seule journée.
 */
export function AbsenceFields({ today }: { today: string }) {
  const [kind, setKind] = useState("conges");
  const [start, setStart] = useState(today);
  const [end, setEnd] = useState("");
  const singleDay = !end || end === start;
  return (
    <>
      <div>
        <label className="label" htmlFor="abs-kind">Type</label>
        <select id="abs-kind" name="kind" className="input" value={kind} onChange={(e) => setKind(e.target.value)}>
          {Object.entries(ABSENCE_KINDS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
        </select>
      </div>
      {kind === "autre" && (
        <div>
          <label className="label" htmlFor="abs-reason">Motif</label>
          <input id="abs-reason" name="reason" required maxLength={80} className="input" placeholder="Ex. : rendez-vous à l’extérieur" autoFocus aria-describedby="abs-reason-help" />
          <p id="abs-reason-help" className="mt-1 text-xs text-muted">Ce motif est visible par tous vos collègues. N’y mettez rien de personnel ni de médical.</p>
        </div>
      )}
      <div>
        <label className="label" htmlFor="abs-start">Du</label>
        <input id="abs-start" name="startDay" type="date" required min={today} value={start} onChange={(e) => setStart(e.target.value)} className="input" />
      </div>
      <div>
        <label className="label" htmlFor="abs-end">Au (inclus)</label>
        <input id="abs-end" name="endDay" type="date" min={start || today} value={end} onChange={(e) => setEnd(e.target.value)} className="input" />
      </div>
      {singleDay && (
        <fieldset className="flex items-end gap-2">
          <legend className="sr-only">Plage horaire (facultatif)</legend>
          <div className="min-w-0 flex-1">
            <label className="label" htmlFor="abs-from">De (facultatif)</label>
            <input id="abs-from" name="startTime" type="time" step={900} className="input" />
          </div>
          <div className="min-w-0 flex-1">
            <label className="label" htmlFor="abs-to">À</label>
            <input id="abs-to" name="endTime" type="time" step={900} className="input" />
          </div>
        </fieldset>
      )}
    </>
  );
}
