"use client";

import { useOptimistic, useState } from "react";
import { createCustomField, deleteCustomField, setCustomFieldValue, updateCustomField } from "@/lib/task-actions";
import { ConflictNote, Popover, useAction, useServerField } from "@/components/client/tasks/bits";

export type FieldData = { id: string; name: string; showOnCard: boolean; value: string };

function FieldInput({ cardId, f }: { cardId: string; f: FieldData }) {
  const { run, error } = useAction();
  const field = useServerField(f.value);
  return (
    <div className="min-w-0">
      <label className="mb-0.5 block text-xs font-semibold uppercase tracking-wider text-muted" htmlFor={`field-${f.id}`}>{f.name}</label>
      <input
        id={`field-${f.id}`}
        value={field.value}
        maxLength={2000}
        onChange={(e) => field.set(e.target.value)}
        onBlur={() => {
          const v = field.value.trim();
          if (field.dirty) run(async () => { await setCustomFieldValue(cardId, f.id, v, field.base); field.saved(v); });
        }}
        onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
        placeholder="—"
        className="w-full rounded border border-line px-2 py-1 text-sm"
      />
      <ConflictNote field={field} theirs={f.value} />
      {error && <p role="alert" className="text-xs text-red-700">{error}</p>}
    </div>
  );
}

function ManageRow({ f }: { f: FieldData }) {
  const { run, error } = useAction();
  const [shown, setShown] = useOptimistic(f.showOnCard);
  return (
    <li className="flex items-center gap-2 text-sm">
      <span className="min-w-0 flex-1 truncate">{f.name}</span>
      <label className="flex items-center gap-1 text-xs text-muted" title="Afficher la valeur sur la tuile">
        <input
          type="checkbox"
          className="h-3.5 w-3.5 accent-navy"
          checked={shown}
          onChange={(e) => { const v = e.target.checked; run(async () => { setShown(v); await updateCustomField(f.id, { showOnCard: v }); }); }}
          aria-label={`Afficher ${f.name} sur la tuile`}
        />
        tuile
      </label>
      <button type="button" className="rounded px-1 text-xs text-muted hover:bg-black/5" aria-label={`Renommer ${f.name}`} onClick={() => { const n = prompt("Nouveau nom du champ", f.name); if (n && n.trim()) run(() => updateCustomField(f.id, { name: n })); }}>✎</button>
      <button type="button" className="rounded px-1 text-xs text-red-700 hover:bg-red-50" aria-label={`Supprimer ${f.name}`} onClick={() => confirm(`Supprimer le champ « ${f.name} » et ses valeurs sur toutes les cartes ?`) && run(() => deleteCustomField(f.id))}>×</button>
      {error && <span role="alert" className="text-xs text-red-700">{error}</span>}
    </li>
  );
}

function ManageFields({ boardId, fields }: { boardId: string; fields: FieldData[] }) {
  const { run, pending, error } = useAction();
  const [name, setName] = useState("");
  return (
    <Popover label="Gérer les champs personnalisés" align="right" className="w-72" buttonClassName="rounded px-2 py-1 text-xs text-muted hover:bg-black/5" button={<>Gérer les champs</>}>
      {() => (
        <div className="space-y-3">
          <p className="font-semibold text-navy">Champs du tableau</p>
          <ul className="space-y-1">
            {fields.length === 0 && <li className="text-xs text-muted">Aucun champ pour l’instant.</li>}
            {fields.map((f) => <ManageRow key={f.id} f={f} />)}
          </ul>
          <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); if (name.trim()) run(async () => { await createCustomField(boardId, name); setName(""); }); }}>
            <label className="sr-only" htmlFor="new-field">Nom du nouveau champ</label>
            <input id="new-field" value={name} maxLength={80} onChange={(e) => setName(e.target.value)} placeholder="Ex. N° de commande" className="input min-w-0 flex-1" />
            <button disabled={pending || !name.trim()} className="btn btn-primary">Ajouter</button>
          </form>
          {error && <p role="alert" className="text-xs text-red-700">{error}</p>}
        </div>
      )}
    </Popover>
  );
}

/** Champs personnalisés du tableau, renseignés carte par carte. */
export function CustomFields({ cardId, boardId, fields, canEdit }: { cardId: string; boardId: string; fields: FieldData[]; canEdit: boolean }) {
  if (!canEdit && fields.every((f) => !f.value)) return null;
  return (
    <section className="mt-6" aria-label="Champs personnalisés">
      <div className="mb-2 flex items-center gap-2">
        <span aria-hidden="true" className="w-5 text-center text-muted">≣</span>
        <h3 className="font-semibold text-navy">Champs personnalisés</h3>
        {canEdit && <span className="ml-auto"><ManageFields boardId={boardId} fields={fields} /></span>}
      </div>
      {fields.length === 0 ? (
        <p className="pl-7 text-sm text-muted">Ajoutez des champs (n° de commande, client, quantité…) avec « Gérer les champs » : ils seront proposés sur toutes les cartes du tableau.</p>
      ) : canEdit ? (
        <div className="grid gap-3 pl-7 sm:grid-cols-2">{fields.map((f) => <FieldInput key={f.id} cardId={cardId} f={f} />)}</div>
      ) : (
        <dl className="grid gap-2 pl-7 sm:grid-cols-2">
          {fields.filter((f) => f.value).map((f) => (
            <div key={f.id}><dt className="text-xs font-semibold uppercase tracking-wider text-muted">{f.name}</dt><dd className="text-sm">{f.value}</dd></div>
          ))}
        </dl>
      )}
    </section>
  );
}
