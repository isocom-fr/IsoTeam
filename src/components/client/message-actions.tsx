"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import {
  deleteChatMessage,
  deleteMessage,
  editChatMessage,
  editMessage,
  markConversationUnread,
  pinChatMessage,
  pinMessage,
  toggleSaved,
  undoDeleteChatMessage,
  undoDeleteMessage,
} from "@/lib/actions";
import { useRouter } from "next/navigation";
import { createTaskFromMessage } from "@/lib/task-card-actions";
import dynamic from "next/dynamic";
import { messageHtml, FormatToggle, type MentionItem, type RichEditorHandle } from "@/components/client/rich-editor-bits";

/** L'éditeur (TipTap) n'est téléchargé que lorsqu'on modifie un message. */
const RichEditor = dynamic(() => import("@/components/client/rich-editor").then((m) => m.RichEditor), {
  ssr: false,
  loading: () => <div className="min-h-[38px] px-3 py-2 text-sm text-muted">Chargement de l’éditeur…</div>,
});

export type EditSource = { html: string; gifs: string[] } | null;

/** Ferme un menu au clic extérieur ou sur Échap. */
function useDismiss(open: boolean, close: () => void, ref: React.RefObject<HTMLElement | null>) {
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) close(); };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") close(); };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open, close, ref]);
}

export type MenuItem = { label: string; onSelect: () => void; danger?: boolean; hidden?: boolean };

/** Menu « Autres options » d'un message. */
export function MoreMenu({ items, align = "right", label = "Autres options" }: { items: MenuItem[]; align?: "left" | "right"; label?: string }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useDismiss(open, () => setOpen(false), ref);
  const shown = items.filter((i) => !i.hidden);
  if (shown.length === 0) return null;
  return (
    <div ref={ref} className="relative">
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} aria-haspopup="menu" aria-label={label} title={label} className="rounded p-1 text-muted hover:bg-black/5 hover:text-text">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="1.8" /><circle cx="12" cy="12" r="1.8" /><circle cx="19" cy="12" r="1.8" /></svg>
      </button>
      {open && (
        <ul role="menu" className={`absolute top-7 z-40 w-56 overflow-hidden rounded-md border border-line bg-white py-1 text-sm shadow-lg ${align === "right" ? "right-0" : "left-0"}`}>
          {shown.map((i) => (
            <li key={i.label} role="none">
              <button type="button" role="menuitem" onClick={() => { setOpen(false); i.onSelect(); }} className={`block w-full px-3 py-1.5 text-left ${i.danger ? "text-red-700 hover:bg-red-50" : "hover:bg-paper"}`}>
                {i.label}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Message supprimé, visible seulement par la personne qui l'a supprimé, avec « Annuler » pendant 10 minutes. */
export function DeletedNotice({ id, kind, deletedAt, label }: { id: string; kind: "message" | "chat"; deletedAt: string; label: string }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [expired, setExpired] = useState(false);
  useEffect(() => {
    const left = new Date(deletedAt).getTime() + 10 * 60_000 - Date.now();
    const t = setTimeout(() => setExpired(true), Math.max(left, 0));
    return () => clearTimeout(t);
  }, [deletedAt]);
  return (
    <p role="status" className="flex flex-wrap items-center gap-2 text-[13px] italic text-muted">
      {label}
      {!expired && (
        <button
          type="button"
          disabled={pending}
          className="font-semibold not-italic text-navy hover:underline"
          onClick={() => start(async () => {
            try {
              await (kind === "message" ? undoDeleteMessage(id) : undoDeleteChatMessage(id));
            } catch (e) {
              setError(e instanceof Error ? e.message : "Annulation impossible.");
            }
          })}
        >
          Annuler
        </button>
      )}
      {expired && <span className="not-italic">Suppression définitive.</span>}
      {error && <span className="not-italic text-red-700">{error}</span>}
    </p>
  );
}

/** Éditeur de modification : reprend le texte, garde les GIF du message. */
function EditBox({ id, source, mentions, onSave, onCancel, children }: {
  id: string;
  source: NonNullable<EditSource>;
  mentions?: MentionItem[];
  onSave: (html: string) => Promise<{ error?: string } | undefined | void>;
  onCancel: () => void;
  children?: React.ReactNode;
}) {
  const editor = useRef<RichEditorHandle>(null);
  const [format, setFormat] = useState(false);
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const save = () =>
    start(async () => {
      try {
        const res = await onSave(messageHtml(editor.current?.getHTML() ?? "", source.gifs));
        if (res && res.error) setError(res.error);
        else onCancel();
      } catch (e) {
        setError(e instanceof Error ? e.message : "Enregistrement impossible.");
      }
    });
  return (
    <div className="mt-1 space-y-2">
      {children}
      <div className="rounded-md border border-line bg-white focus-within:border-navy">
        <RichEditor id={`edit-${id}`} handleRef={editor} initialHtml={source.html} items={mentions} placeholder="Message" onSubmit={save} autoFocus toolbar={format} />
      </div>
      {source.gifs.length > 0 && <p className="text-xs text-muted">Le GIF du message est conservé.</p>}
      {error && <p className="text-xs text-red-700">{error}</p>}
      <div className="flex items-center gap-2">
        <FormatToggle on={format} onToggle={() => setFormat(!format)} />
        <button className="btn btn-primary" disabled={pending} onClick={save}>Enregistrer</button>
        <button className="btn btn-ghost" onClick={onCancel}>Annuler</button>
      </div>
    </div>
  );
}

/** Message de canal : menu « … » (enregistrer, épingler, modifier, supprimer) et modification sur place. */
export function EditableMessage({
  id,
  source,
  mentions,
  subject,
  canEdit,
  canDelete,
  canPin,
  pinned,
  saved,
  children,
  meta,
}: {
  id: string;
  source: EditSource;
  mentions?: MentionItem[];
  subject?: string | null;
  canEdit: boolean;
  canDelete: boolean;
  canPin: boolean;
  pinned: boolean;
  saved: boolean;
  children: React.ReactNode;
  meta: React.ReactNode;
}) {
  const [editing, setEditing] = useState(false);
  const [subj, setSubj] = useState(subject ?? "");
  const router = useRouter();
  const [, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const isRoot = subject !== undefined;
  const run = (fn: () => Promise<unknown>) => start(async () => {
    setError(null);
    try { await fn(); } catch (e) { setError(e instanceof Error ? e.message : "Action impossible."); }
  });
  return (
    <div className="min-w-0 flex-1">
      <div className="flex items-start justify-between gap-2">
        {meta}
        <div className="opacity-100 transition sm:opacity-0 sm:focus-within:opacity-100 sm:group-hover/msg:opacity-100 [&:has([aria-expanded=true])]:opacity-100">
          <MoreMenu
            items={[
              { label: saved ? "Retirer des éléments enregistrés" : "Enregistrer ce message", onSelect: () => run(() => toggleSaved("message", id)) },
              { label: pinned ? "Désépingler" : "Épingler", onSelect: () => run(() => pinMessage(id, !pinned)), hidden: !canPin },
              { label: "Créer une tâche", onSelect: () => run(async () => router.push((await createTaskFromMessage("message", id)).href)) },
              { label: "Modifier", onSelect: () => { setSubj(subject ?? ""); setEditing(true); }, hidden: !canEdit || !source },
              {
                label: "Supprimer",
                danger: true,
                hidden: !canDelete,
                onSelect: () => run(() => deleteMessage(id)),
              },
            ]}
          />
        </div>
      </div>
      {error && <p className="text-xs text-red-700">{error}</p>}
      {editing && source ? (
        <EditBox id={id} source={source} mentions={mentions} onCancel={() => setEditing(false)} onSave={(html) => editMessage(id, html, isRoot ? subj : undefined)}>
          {isRoot && <input className="input font-semibold" value={subj} onChange={(e) => setSubj(e.target.value)} placeholder="Objet (facultatif)" aria-label="Objet" />}
        </EditBox>
      ) : (
        children
      )}
    </div>
  );
}

/** Bulle de conversation : menu « … » (enregistrer, épingler, non lu, modifier, supprimer). */
export function ChatBubble({
  id,
  conversationId,
  source,
  mine,
  pinned,
  saved,
  children,
}: {
  id: string;
  conversationId: string;
  source: EditSource;
  mine: boolean;
  pinned: boolean;
  saved: boolean;
  children: React.ReactNode;
}) {
  const [editing, setEditing] = useState(false);
  const router = useRouter();
  const [, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const run = (fn: () => Promise<unknown>) => start(async () => {
    setError(null);
    try { await fn(); } catch (e) { setError(e instanceof Error ? e.message : "Action impossible."); }
  });
  if (editing && source)
    return (
      <div className="w-full max-w-[560px] rounded-lg bg-white p-2 shadow-sm">
        <EditBox id={id} source={source} onCancel={() => setEditing(false)} onSave={(html) => editChatMessage(id, html)} />
      </div>
    );
  return (
    <div className={`group/bubble relative flex items-start gap-1 ${mine ? "flex-row-reverse" : ""}`}>
      {children}
      <div className="flex shrink-0 items-center opacity-100 transition sm:opacity-0 sm:focus-within:opacity-100 sm:group-hover/bubble:opacity-100 [&:has([aria-expanded=true])]:opacity-100">
        <MoreMenu
          align={mine ? "right" : "left"}
          items={[
            { label: saved ? "Retirer des éléments enregistrés" : "Enregistrer ce message", onSelect: () => run(() => toggleSaved("chat", id)) },
            { label: pinned ? "Désépingler" : "Épingler", onSelect: () => run(() => pinChatMessage(id, !pinned)) },
            { label: "Créer une tâche", onSelect: () => run(async () => router.push((await createTaskFromMessage("chat", id)).href)) },
            { label: "Marquer comme non lu", onSelect: () => run(() => markConversationUnread(conversationId, id)), hidden: mine },
            { label: "Modifier", onSelect: () => setEditing(true), hidden: !mine || !source },
            { label: "Supprimer", danger: true, hidden: !mine, onSelect: () => run(() => deleteChatMessage(id)) },
          ]}
        />
      </div>
      {error && <p className="absolute top-full text-xs text-red-700">{error}</p>}
    </div>
  );
}
