"use client";

import { useCallback, useEffect, useRef, useState, useTransition } from "react";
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
import { AlarmClock, Bell, BellOff, Bookmark, BookmarkMinus, CheckSquare, Copy, Eye, EyeOff, Forward, Quote, Languages, Link2, ListTodo, Mail, Pencil, Pin, PinOff, SmilePlus, Trash2 } from "lucide-react";
import { markChannelMessageUnread } from "@/lib/forward-actions";
import { quoteMessage, registerMessage } from "@/components/client/message-shortcuts";
import { useQuickReactions, usePrefs } from "@/components/client/prefs";
import { QuickReactionsEditor } from "@/components/client/compose-prefs";
import { ContextMenu } from "@/components/client/menu";
import { SelectBox, startSelection } from "@/components/client/selection";
import { Emoji } from "@/components/emoji";
import { EmojiPanel, pushRecentEmoji } from "@/components/client/emoji-panel";
import { REACT_EVENT, type ReactEventDetail } from "@/components/client/reactions";
import { ForwardDialog } from "@/components/client/forward-dialog";
import { ReminderPicker } from "@/components/client/lotb";
import { setThreadFollow } from "@/lib/lotb-actions";
import { createTaskFromMessage } from "@/lib/task-card-actions";
import { anchorStyle } from "@/lib/anchor";
import { MoreMenu, useDismiss, type MenuItem } from "@/components/client/menu";
export { MoreMenu, type MenuItem };
import dynamic from "next/dynamic";
import { messageHtml, FormatToggle, type MentionItem, type RichEditorHandle } from "@/components/client/rich-editor-bits";

/** L'éditeur (TipTap) n'est téléchargé que lorsqu'on modifie un message. */
const RichEditor = dynamic(() => import("@/components/client/rich-editor").then((m) => m.RichEditor), {
  ssr: false,
  loading: () => <div className="min-h-[38px] px-3 py-2 text-sm text-muted">Chargement de l’éditeur…</div>,
});

export type EditSource = { html: string; gifs: string[] } | null;


/** Flèche ↑ dans une zone de saisie vide : ouvre la modification de ce message (détail : son id). */
export const EDIT_LAST_EVENT = "isoteams:edit-last";
function useEditLast(id: string, enabled: boolean, open: () => void) {
  useEffect(() => {
    if (!enabled) return;
    const on = (ev: Event) => {
      if ((ev as CustomEvent<{ id: string }>).detail.id === id) open();
    };
    window.addEventListener(EDIT_LAST_EVENT, on);
    return () => window.removeEventListener(EDIT_LAST_EVENT, on);
  }, [id, enabled, open]);
}

/** Ouvre la modification de mon dernier message parmi les éléments du sélecteur (data-own = id du message). */
export function editLastOwn(selector: string) {
  const all = document.querySelectorAll<HTMLElement>(selector);
  const id = all[all.length - 1]?.dataset.own;
  if (id) window.dispatchEvent(new CustomEvent(EDIT_LAST_EVENT, { detail: { id } }));
}

export { QUOTE_EVENT } from "@/components/client/message-shortcuts";

/** Menu « Autres options » d'un message. */
/** Lien direct vers un message (page actuelle + ancre). */
function messageLink(id: string) {
  const u = new URL(window.location.href);
  u.hash = `msg-${id}`;
  return u.toString();
}
const shareByMail = (text: string, id: string) =>
  window.open(`mailto:?subject=${encodeURIComponent("Message IsoTeams")}&body=${encodeURIComponent(`${text.slice(0, 1500)}\n\n${messageLink(id)}`)}`, "_self");
const translate = (text: string) =>
  window.open(`https://translate.google.com/?sl=auto&tl=fr&op=translate&text=${encodeURIComponent(text.slice(0, 4000))}`, "_blank", "noopener,noreferrer");

/** Réaction (avec mémorisation dans « Récent ») : la liste des réactions du message écoute cet événement. */
function reactTo(messageId: string, emoji: string) {
  pushRecentEmoji(emoji);
  window.dispatchEvent(new CustomEvent<ReactEventDetail>(REACT_EVENT, { detail: { messageId, emoji } }));
}

/**
 * Réglage « actions au clic droit » : la barre de survol est masquée (ordinateur) et le clic droit
 * ouvre le menu complet, réactions rapides en tête. Sur téléphone, rien ne change (« … » et appui long).
 */
function useRightClickMenu(messageId: string, canReact: boolean, items: MenuItem[]) {
  const { rightClickActions } = usePrefs();
  const quick = useQuickReactions();
  const [at, setAt] = useState<{ x: number; y: number } | null>(null);
  const onContextMenu = (e: React.MouseEvent) => {
    if (!rightClickActions) return;
    // Clic droit sur un lien, une image ou une sélection de texte : menu du navigateur.
    if ((e.target as HTMLElement).closest("a, img, input, textarea, [contenteditable=true]") || window.getSelection()?.toString()) return;
    e.preventDefault();
    setAt({ x: e.clientX, y: e.clientY });
  };
  const menu = at && (
    <ContextMenu
      at={at}
      items={items}
      onClose={() => setAt(null)}
      header={
        canReact ? (
          <div className="flex items-center justify-between gap-1 px-2 pb-1">
            {quick.map((e) => (
              <button key={e} type="button" role="menuitem" onClick={() => { reactTo(messageId, e); setAt(null); }} className="flex h-9 w-9 items-center justify-center rounded-md hover:scale-110 hover:bg-paper" aria-label={`Réagir avec ${e}`}>
                <Emoji e={e} size={24} />
              </button>
            ))}
          </div>
        ) : null
      }
    />
  );
  return { rightClickActions, onContextMenu, menu };
}

/**
 * Barre au survol d'un message, comme dans Teams : réactions rapides, autres réactions, modifier, menu « … ».
 * Sur téléphone (pas de survol), seul le menu « … » reste visible.
 */
function MessageToolbar({
  messageId,
  canReact,
  canEdit,
  onEdit,
  items,
  align = "right",
}: {
  messageId: string;
  canReact: boolean;
  canEdit: boolean;
  onEdit: () => void;
  items: MenuItem[];
  align?: "left" | "right";
}) {
  const [picker, setPicker] = useState(false);
  const [customize, setCustomize] = useState(false);
  const [pickerPos, setPickerPos] = useState<React.CSSProperties>({});
  const ref = useRef<HTMLDivElement>(null);
  useDismiss(picker, () => { setPicker(false); setCustomize(false); }, ref);
  const quick = useQuickReactions();
  const react = (emoji: string) => reactTo(messageId, emoji);
  const btn = "flex h-8 w-8 items-center justify-center rounded-md text-muted transition hover:bg-paper hover:text-text";
  return (
    <div ref={ref} className="relative flex items-center gap-0.5 rounded-lg border-line bg-white sm:border sm:px-1 sm:py-0.5 sm:shadow-md">
      {canReact && (
        <span className="hidden items-center gap-0.5 sm:flex">
          {quick.map((e) => (
            <button key={e} type="button" onClick={() => react(e)} className={`${btn} hover:scale-110`} aria-label={`Réagir avec ${e}`} title="Réagir">
              <Emoji e={e} size={22} />
            </button>
          ))}
          <button type="button" onClick={(e) => { setPickerPos(anchorStyle(e.currentTarget, 352, 430, align)); setPicker(!picker); }} aria-expanded={picker} className={btn} aria-label="Plus de réactions" title="Plus de réactions">
            <SmilePlus size={18} strokeWidth={2} aria-hidden />
          </button>
          <span className="mx-0.5 h-5 w-px bg-line" aria-hidden />
        </span>
      )}
      {canEdit && (
        <button type="button" onClick={onEdit} className={`${btn} hidden sm:flex`} aria-label="Modifier" title="Modifier">
          <Pencil size={16} strokeWidth={2} aria-hidden />
        </button>
      )}
      <MoreMenu items={items} align={align} />
      {picker && (
        <div style={{ ...pickerPos, width: undefined }} className="z-50 overflow-hidden rounded-lg border border-line bg-white shadow-xl">
          {customize ? (
            <div className="max-h-[80vh] w-[352px] overflow-y-auto p-3">
              <QuickReactionsEditor onDone={() => setCustomize(false)} />
            </div>
          ) : (
            <>
              <EmojiPanel onPick={(e) => { react(e); setPicker(false); }} />
              <button type="button" onClick={() => setCustomize(true)} className="w-full border-t border-line px-3 py-2 text-left text-xs font-semibold text-navy hover:bg-paper">
                Personnaliser les réactions rapides
              </button>
            </>
          )}
        </div>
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
  canReact = false,
  text = "",
  mine = false,
  followable = false,
  following = true,
  author = "",
  date,
  hasCopies = false,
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
  canReact?: boolean;
  text?: string;
  mine?: boolean;
  followable?: boolean;
  following?: boolean;
  /** Auteur et date, pour citer le message (Alt+R). */
  author?: string;
  date?: string;
  /** Publication dans plusieurs canaux (par moi) : modifier ou supprimer peut s'appliquer aux copies. */
  hasCopies?: boolean;
}) {
  const [editing, setEditing] = useState(false);
  const [forwarding, setForwarding] = useState(false);
  const [reminding, setReminding] = useState(false);
  useEffect(() => registerMessage(id, { author, text, date, mine }), [id, author, text, date, mine]);
  const [copied, setCopied] = useState(false);
  const openEdit = useCallback(() => setEditing(true), []);
  useEditLast(id, canEdit, openEdit);
  const [subj, setSubj] = useState(subject ?? "");
  const [applyCopies, setApplyCopies] = useState(true);
  const router = useRouter();
  const [, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const isRoot = subject !== undefined;
  const run = (fn: () => Promise<unknown>) => start(async () => {
    setError(null);
    try { await fn(); } catch (e) { setError(e instanceof Error ? e.message : "Action impossible."); }
  });
  const items: MenuItem[] = [

              { label: "Transférer", icon: Forward, kbd: "F", onSelect: () => setForwarding(true) },
              { label: "Sélectionner", icon: CheckSquare, onSelect: () => startSelection("message", id) },
              { label: copied ? "Lien copié" : "Copier le lien", icon: Link2, onSelect: () => { void navigator.clipboard?.writeText(messageLink(id)).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1500); }); } },
              { label: "Copier le texte", icon: Copy, hidden: !text && !subject, onSelect: () => void navigator.clipboard?.writeText([subject, text].filter(Boolean).join("\n\n")) },
              { label: saved ? "Retirer des éléments enregistrés" : "Enregistrer ce message", icon: saved ? BookmarkMinus : Bookmark, kbd: "S", onSelect: () => run(() => toggleSaved("message", id)) },
              { label: "Rappelez-le moi", icon: AlarmClock, hidden: !canReact, onSelect: () => setReminding(true) },
              { label: hasCopies ? "Supprimer dans ce canal" : "Supprimer", icon: Trash2, danger: true, kbd: "Suppr", hidden: !canDelete, onSelect: () => run(() => deleteMessage(id)) },
              { label: "Supprimer partout (toutes les copies)", icon: Trash2, danger: true, hidden: !hasCopies, onSelect: () => run(() => deleteMessage(id, true)) },
              { label: pinned ? "Désépingler" : "Épingler pour tout le monde", icon: pinned ? PinOff : Pin, kbd: "P", onSelect: () => run(() => pinMessage(id, !pinned)), hidden: !canPin },
              { label: following ? "Ne plus suivre la conversation" : "Suivre la conversation", icon: following ? BellOff : Bell, hidden: !followable, onSelect: () => run(() => setThreadFollow(id, !following)) },
              { label: "Marquer comme non lu", icon: EyeOff, kbd: "U", sep: true, hidden: mine || !canReact, onSelect: () => run(() => markChannelMessageUnread(id)) },
              { label: "Partager par e-mail", icon: Mail, sep: mine || !canReact, onSelect: () => shareByMail([subject, text].filter(Boolean).join("\n\n"), id) },
              { label: "Traduire", icon: Languages, hidden: !text, onSelect: () => translate(text) },
              { label: "Créer une tâche", icon: ListTodo, sep: true, onSelect: () => run(async () => router.push((await createTaskFromMessage("message", id)).href)) },
              { label: "Modifier", icon: Pencil, onSelect: () => { setSubj(subject ?? ""); setEditing(true); }, hidden: !canEdit || !source },
  ];
  const rc = useRightClickMenu(id, canReact, items);
  return (
    <div className="min-w-0 flex-1" onContextMenu={rc.onContextMenu}>
      {rc.menu}
      <div className="flex items-start justify-between gap-2">
        <span className="flex min-w-0 items-start gap-2">
          <span className="pt-0.5"><SelectBox kind="message" id={id} /></span>
          {meta}
        </span>
        <div className={`${rc.rightClickActions ? "sm:hidden" : ""} opacity-100 transition sm:absolute sm:-top-4 sm:right-3 sm:z-20 sm:opacity-0 sm:focus-within:opacity-100 sm:group-hover/msg:opacity-100 [&:has([aria-expanded=true])]:opacity-100`}>
          <MessageToolbar
            messageId={id}
            canReact={canReact}
            canEdit={canEdit && !!source}
            onEdit={() => { setSubj(subject ?? ""); setEditing(true); }}
            items={items}
          />
        </div>
      </div>
      {error && <p className="text-xs text-red-700">{error}</p>}
      {forwarding && <ForwardDialog source={{ kind: "message", id }} onClose={() => setForwarding(false)} />}
      {reminding && <div className="relative"><ReminderPicker kind="message" id={id} onClose={() => setReminding(false)} /></div>}
      {editing && source ? (
        <EditBox id={id} source={source} mentions={mentions} onCancel={() => setEditing(false)} onSave={(html) => editMessage(id, html, isRoot ? subj : undefined, hasCopies && applyCopies)}>
          {isRoot && <input className="input font-semibold" value={subj} onChange={(e) => setSubj(e.target.value)} placeholder="Objet (facultatif)" aria-label="Objet" />}
          {hasCopies && (
            <label className="flex items-center gap-2 text-xs">
              <input type="checkbox" checked={applyCopies} onChange={(e) => setApplyCopies(e.target.checked)} />
              Appliquer aussi aux copies dans les autres canaux
            </label>
          )}
        </EditBox>
      ) : (
        children
      )}
    </div>
  );
}

/** Bulle de conversation, disposée comme dans Teams : barre au survol posée sur le haut de la bulle, statut de lecture à droite. */
export function ChatBubble({
  id,
  conversationId,
  source,
  mine,
  pinned,
  saved,
  children,
  text = "",
  author = "",
  date,
  status,
  readBy,
  header = false,
}: {
  id: string;
  conversationId: string;
  source: EditSource;
  mine: boolean;
  pinned: boolean;
  saved: boolean;
  children: React.ReactNode;
  text?: string;
  author?: string;
  date?: string;
  /** Pictogramme d'envoi / de lecture, affiché à droite de la bulle. */
  status?: React.ReactNode;
  /** Discussion de groupe : qui a lu ce message. */
  readBy?: { names: string[]; total: number };
  /** Ligne « Nom heure » affichée au-dessus de la bulle : la barre de survol se place au-dessus d'elle. */
  header?: boolean;
}) {
  const [editing, setEditing] = useState(false);
  const [forwarding, setForwarding] = useState(false);
  const [readers, setReaders] = useState(false);
  const [reminding, setReminding] = useState(false);
  const openEdit = useCallback(() => setEditing(true), []);
  useEditLast(id, mine && !!source, openEdit);
  useEffect(() => registerMessage(id, { author, text, date, mine }), [id, author, text, date, mine]);
  const [copied, setCopied] = useState(false);
  const router = useRouter();
  const [, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const readersRef = useRef<HTMLDivElement>(null);
  useDismiss(readers, () => setReaders(false), readersRef);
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
  const n = readBy?.names.length ?? 0;
  const items: MenuItem[] = [

              { label: "Répondre avec une citation", icon: Quote, kbd: "Q", hidden: !text, onSelect: () => quoteMessage(author, text, date) },
              { label: "Transférer", icon: Forward, kbd: "F", onSelect: () => setForwarding(true) },
              { label: "Sélectionner", icon: CheckSquare, onSelect: () => startSelection("chat", id) },
              { label: copied ? "Lien copié" : "Copier le lien", icon: Link2, onSelect: () => { void navigator.clipboard?.writeText(messageLink(id)).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1500); }); } },
              { label: "Copier le texte", icon: Copy, hidden: !text, onSelect: () => void navigator.clipboard?.writeText(text) },
              { label: saved ? "Retirer des éléments enregistrés" : "Enregistrer ce message", icon: saved ? BookmarkMinus : Bookmark, kbd: "S", onSelect: () => run(() => toggleSaved("chat", id)) },
              { label: "Rappelez-le moi", icon: AlarmClock, onSelect: () => setReminding(true) },
              { label: "Supprimer", icon: Trash2, danger: true, kbd: "Suppr", hidden: !mine, onSelect: () => run(() => deleteChatMessage(id)) },
              { label: pinned ? "Désépingler" : "Épingler pour tout le monde", icon: pinned ? PinOff : Pin, kbd: "P", onSelect: () => run(() => pinChatMessage(id, !pinned)) },
              { label: `Lu par ${n} membre${n > 1 ? "s" : ""} sur ${readBy?.total ?? 0}`, icon: Eye, hidden: !readBy, onSelect: () => setReaders(true) },
              { label: "Marquer comme non lu", icon: EyeOff, kbd: "U", sep: true, hidden: mine, onSelect: () => run(() => markConversationUnread(conversationId, id)) },
              { label: "Partager par e-mail", icon: Mail, sep: mine, onSelect: () => shareByMail(text, id) },
              { label: "Traduire", icon: Languages, hidden: !text, onSelect: () => translate(text) },
              { label: "Créer une tâche", icon: ListTodo, sep: true, onSelect: () => run(async () => router.push((await createTaskFromMessage("chat", id)).href)) },
              { label: "Modifier", icon: Pencil, onSelect: () => setEditing(true), hidden: !mine || !source },
  ];
  return (
    <ChatBubbleFrame id={id} mine={mine} items={items}>
    {(rc) => (
    <div className={`group/bubble flex items-end gap-1.5 ${mine ? "justify-end" : ""}`} onContextMenu={rc.onContextMenu}>
      {rc.menu}
      <span className="self-center"><SelectBox kind="chat" id={id} /></span>
      <div className={`relative flex min-w-0 items-start gap-1 ${mine ? "flex-row-reverse" : ""}`}>
        {children}
        {/* Barre de survol au-dessus de la bulle, alignée à droite, sans masquer le nom ni l'heure (ligne au-dessus de la bulle). */}
        <div className={`${rc.rightClickActions ? "sm:hidden" : ""} flex shrink-0 items-center opacity-100 transition sm:absolute sm:bottom-full sm:right-0 sm:z-20 sm:pointer-events-none sm:opacity-0 sm:focus-within:pointer-events-auto sm:focus-within:opacity-100 sm:group-hover/bubble:pointer-events-auto sm:group-hover/bubble:opacity-100 [&:has([aria-expanded=true])]:pointer-events-auto [&:has([aria-expanded=true])]:opacity-100 ${header ? "sm:pb-5" : "sm:pb-0.5"}`}>
          <MessageToolbar
            messageId={id}
            canReact
            canEdit={mine && !!source}
            onEdit={() => setEditing(true)}
            align={mine ? "right" : "left"}
            items={items}
          />
        </div>
        {reminding && <ReminderPicker kind="chat" id={id} align={mine ? "right" : "left"} onClose={() => setReminding(false)} />}
        {readers && readBy && (
          <div ref={readersRef} className={`absolute top-full z-40 mt-1 w-60 rounded-lg border border-line bg-white p-3 text-sm shadow-xl ${mine ? "right-0" : "left-0"}`}>
            <p className="mb-1.5 font-semibold">Lu par {n} sur {readBy.total}</p>
            {n === 0 ? <p className="text-muted">Personne pour l’instant.</p> : <ul className="space-y-0.5">{readBy.names.map((name) => <li key={name}>{name}</li>)}</ul>}
          </div>
        )}
      </div>
      {status}
      {forwarding && <ForwardDialog source={{ kind: "chat", id }} onClose={() => setForwarding(false)} />}
      {error && <p className="text-xs text-red-700">{error}</p>}
    </div>
    )}
    </ChatBubbleFrame>
  );
}

/** Menu du clic droit d'une bulle (réglage « actions au clic droit »), en composant pour respecter l'ordre des hooks. */
function ChatBubbleFrame({ id, items, children }: { id: string; mine: boolean; items: MenuItem[]; children: (rc: ReturnType<typeof useRightClickMenu>) => React.ReactNode }) {
  const rc = useRightClickMenu(id, true, items);
  return <>{children(rc)}</>;
}
