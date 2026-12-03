"use client";

import { useState, useTransition } from "react";
import { deleteMessage, editMessage } from "@/lib/actions";
import { IconEdit, IconTrash } from "@/components/icons";

export function MessageActions({ id, canEdit, canDelete, onEdit }: { id: string; canEdit: boolean; canDelete: boolean; onEdit?: () => void }) {
  const [pending, start] = useTransition();
  if (!canEdit && !canDelete) return null;
  return (
    <div className="flex items-center gap-0.5 opacity-100 transition sm:opacity-0 sm:group-hover/msg:opacity-100 sm:focus-within:opacity-100">
      {canEdit && onEdit && (
        <button type="button" onClick={onEdit} className="rounded p-1 text-muted hover:bg-black/5 hover:text-text" aria-label="Edit message">
          <IconEdit width={15} height={15} />
        </button>
      )}
      {canDelete && (
        <button
          type="button"
          disabled={pending}
          onClick={() => {
            if (confirm("Delete this message? Replies will be deleted too.")) start(() => deleteMessage(id));
          }}
          className="rounded p-1 text-muted hover:bg-red-50 hover:text-red-700"
          aria-label="Delete message"
        >
          <IconTrash width={15} height={15} />
        </button>
      )}
    </div>
  );
}

/** Message text with in-place editing for the author. */
export function EditableMessage({
  id,
  body,
  canEdit,
  canDelete,
  children,
  meta,
}: {
  id: string;
  body: string;
  canEdit: boolean;
  canDelete: boolean;
  children: React.ReactNode;
  meta: React.ReactNode;
}) {
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(body);
  const [pending, start] = useTransition();
  return (
    <div className="min-w-0 flex-1">
      <div className="flex items-start justify-between gap-2">
        {meta}
        <MessageActions id={id} canEdit={canEdit} canDelete={canDelete} onEdit={() => { setValue(body); setEditing(true); }} />
      </div>
      {editing ? (
        <div className="mt-1">
          <textarea className="input min-h-20" value={value} onChange={(e) => setValue(e.target.value)} autoFocus />
          <div className="mt-2 flex gap-2">
            <button
              className="btn btn-primary py-1.5"
              disabled={pending || !value.trim()}
              onClick={() => start(async () => { await editMessage(id, value); setEditing(false); })}
            >
              Save
            </button>
            <button className="btn btn-ghost py-1.5" onClick={() => setEditing(false)}>Cancel</button>
          </div>
        </div>
      ) : (
        children
      )}
    </div>
  );
}
