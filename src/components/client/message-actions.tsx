"use client";

import { useState, useTransition } from "react";
import { deleteMessage, editMessage } from "@/lib/actions";
import { IconEdit, IconTrash } from "@/components/icons";

export function MessageActions({ id, canEdit, canDelete, onEdit }: { id: string; canEdit: boolean; canDelete: boolean; onEdit?: () => void }) {
  const [pending, start] = useTransition();
  if (!canEdit && !canDelete) return null;
  return (
    <div className="flex items-center gap-0.5 rounded-md opacity-100 transition sm:opacity-0 sm:group-hover/msg:opacity-100 sm:focus-within:opacity-100">
      {canEdit && onEdit && (
        <button type="button" onClick={onEdit} className="rounded p-1 text-muted hover:bg-black/5 hover:text-text" aria-label="Modifier le message" title="Modifier">
          <IconEdit width={15} height={15} />
        </button>
      )}
      {canDelete && (
        <button
          type="button"
          disabled={pending}
          onClick={() => {
            if (confirm("Supprimer ce message ? Les réponses seront aussi supprimées.")) start(() => deleteMessage(id));
          }}
          className="rounded p-1 text-muted hover:bg-red-50 hover:text-red-700"
          aria-label="Supprimer le message"
          title="Supprimer"
        >
          <IconTrash width={15} height={15} />
        </button>
      )}
    </div>
  );
}

/** Message avec modification sur place pour son auteur. */
export function EditableMessage({
  id,
  body,
  subject,
  canEdit,
  canDelete,
  children,
  meta,
}: {
  id: string;
  body: string;
  subject?: string | null;
  canEdit: boolean;
  canDelete: boolean;
  children: React.ReactNode;
  meta: React.ReactNode;
}) {
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(body);
  const [subj, setSubj] = useState(subject ?? "");
  const [pending, start] = useTransition();
  const isRoot = subject !== undefined;
  return (
    <div className="min-w-0 flex-1">
      <div className="flex items-start justify-between gap-2">
        {meta}
        <MessageActions id={id} canEdit={canEdit} canDelete={canDelete} onEdit={() => { setValue(body); setSubj(subject ?? ""); setEditing(true); }} />
      </div>
      {editing ? (
        <div className="mt-1 space-y-2">
          {isRoot && <input className="input font-semibold" value={subj} onChange={(e) => setSubj(e.target.value)} placeholder="Objet (facultatif)" aria-label="Objet" />}
          <textarea className="input min-h-20" value={value} onChange={(e) => setValue(e.target.value)} autoFocus aria-label="Message" />
          <div className="flex gap-2">
            <button
              className="btn btn-primary"
              disabled={pending || (!value.trim() && !subj.trim())}
              onClick={() => start(async () => { await editMessage(id, value, isRoot ? subj : undefined); setEditing(false); })}
            >
              Enregistrer
            </button>
            <button className="btn btn-ghost" onClick={() => setEditing(false)}>Annuler</button>
          </div>
        </div>
      ) : (
        children
      )}
    </div>
  );
}
