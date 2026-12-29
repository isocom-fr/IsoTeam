"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useTransition } from "@/components/client/use-safe-transition";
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
import Link from "next/link";
import { AlarmClock, Bell, BellOff, Bookmark, BookmarkMinus, CalendarClock, CheckSquare, Copy, Eye, EyeOff, Forward, Quote, Languages, Link2, ListTodo, Mail, MessageSquareShare, Pencil, Pin, PinOff, Settings2, SmilePlus, Trash2 } from "lucide-react";
import { markChannelMessageUnread } from "@/lib/forward-actions";
import { quoteMessage, registerMessage } from "@/components/client/message-shortcuts";
import { useQuickReactions, usePrefs } from "@/components/client/prefs";
import { QuickReactionsEditor } from "@/components/client/compose-prefs";
import { ContextArea } from "@/components/client/menu";
import { SelectBox, startSelection } from "@/components/client/selection";
import { Emoji } from "@/components/emoji";
import { pushRecentEmoji } from "@/components/client/emoji-recent";
import { EmojiButton } from "@/components/client/expression-picker";
import { REACT_EVENT, type ReactEventDetail } from "@/components/client/reactions";
import { ForwardDialog } from "@/components/client/forward-dialog";
import { ReminderPicker, reminderChoices, remindFromMenu } from "@/components/client/lotb";
import { setThreadFollow } from "@/lib/lotb-actions";
import { createTaskFromMessage } from "@/lib/task-card-actions";
import { anchorStyle } from "@/lib/anchor";
import { MoreMenu, useDismiss, type MenuItem } from "@/components/client/menu";
export { MoreMenu, type MenuItem };
import dynamic from "next/dynamic";
import { messageHtml, FormatToggle, type MentionItem, type RichEditorHandle } from "@/components/client/rich-editor-bits";
import { errorText } from "@/lib/user-error";
import { keptUnread } from "@/components/client/kept-unread";

// Sélecteur chargé à l'ouverture seulement : il embarque le catalogue des émojis (audit du 23/12/2026).
const EmojiPanel = dynamic(() => import("@/components/client/emoji-panel").then((m) => m.EmojiPanel), { ssr: false, loading: () => <div className="h-[380px] w-[352px] max-w-full" aria-busy="true" /> });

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
  // Les conversations déjà visitées restent dans la page, masquées : on ne garde que ce qui est affiché.
  const id = [...document.querySelectorAll<HTMLElement>(selector)].filter((el) => el.getClientRects().length > 0).at(-1)?.dataset.own;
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
/** Langue cible de « Traduire » (réglage de ce navigateur). */
const TRANSLATE_KEY = "isoteams-translate-to";
const LANGS: [string, string][] = [["fr", "Français"], ["en", "Anglais"], ["es", "Espagnol"], ["de", "Allemand"], ["it", "Italien"], ["pt", "Portugais"], ["nl", "Néerlandais"]];
function translateTarget() {
  try {
    return localStorage.getItem(TRANSLATE_KEY) || "fr";
  } catch {
    return "fr";
  }
}
const translate = (text: string) =>
  window.open(`https://translate.google.com/?sl=auto&tl=${translateTarget()}&op=translate&text=${encodeURIComponent(text.slice(0, 4000))}`, "_blank", "noopener,noreferrer");

/** Fil de canal qui contient le message (pour « Répondre avec une citation » dans un canal). */
const threadOf = (id: string) => document.getElementById(`msg-${id}`)?.closest<HTMLElement>("[data-thread-id]")?.dataset.threadId;

type MenuOpts = {
  kind: "message" | "chat";
  id: string;
  text: string;
  subject?: string | null;
  author: string;
  date?: string;
  mine: boolean;
  canEdit: boolean;
  canDelete: boolean;
  canPin: boolean;
  pinned: boolean;
  saved: boolean;
  copied: boolean;
  hasCopies?: boolean;
  edit: () => void;
  forward: () => void;
  copyLink: () => void;
  remindCustom: () => void;
  note: (t: React.ReactNode) => void;
  run: (fn: () => Promise<unknown>) => void;
  markUnread: () => Promise<unknown>;
  createTask: () => void;
  extra: MenuItem[];
};

/**
 * Menu d'un message dans l'ordre de Teams (lot D2) : citer, modifier, transférer, copier le lien, supprimer,
 * enregistrer, rappel, épingler, non lu, e-mail, traduction, tâche ; puis les actions propres à IsoTeams.
 */
function messageMenu(o: MenuOpts): MenuItem[] {
  const full = [o.subject, o.text].filter(Boolean).join("\n\n");
  const target = typeof window === "undefined" ? "fr" : translateTarget();
  return [
    { label: "Répondre avec une citation", icon: Quote, kbd: "Q", hidden: !full, onSelect: () => quoteMessage(o.author, full, o.date, o.kind === "message" ? threadOf(o.id) : undefined, o.id) },
    { label: "Modifier", icon: Pencil, kbd: "E", hidden: !o.canEdit, onSelect: o.edit },
    {
      label: "Transférer",
      icon: Forward,
      kbd: "F",
      onSelect: o.forward,
      children: [
        { label: "Vers une conversation ou un canal…", icon: MessageSquareShare, onSelect: o.forward },
        { label: "Par e-mail", icon: Mail, onSelect: () => shareByMail(full, o.id) },
      ],
    },
    { label: o.copied ? "Lien copié" : "Copier le lien", icon: Link2, onSelect: o.copyLink },
    { label: o.hasCopies ? "Supprimer dans ce canal" : "Supprimer", icon: Trash2, danger: true, kbd: "Suppr", hidden: !o.canDelete, onSelect: () => o.run(() => (o.kind === "message" ? deleteMessage(o.id) : deleteChatMessage(o.id))) },
    { label: "Supprimer partout (toutes les copies)", icon: Trash2, danger: true, hidden: !o.hasCopies || !o.canDelete, onSelect: () => o.run(() => deleteMessage(o.id, true)) },
    {
      label: o.saved ? "Retirer des éléments enregistrés" : "Enregistrer",
      icon: o.saved ? BookmarkMinus : Bookmark,
      kbd: "S",
      // Dit où retrouver le message : Éléments enregistrés (menu de l'avatar, et « … » en haut à droite).
      onSelect: () =>
        o.run(async () => {
          await toggleSaved(o.kind, o.id);
          o.note(o.saved ? "Retiré des éléments enregistrés." : <>Enregistré. <Link href="/enregistres" className="font-semibold underline">Voir les éléments enregistrés</Link></>);
        }),
    },
    {
      label: "Rappelez-le moi",
      icon: AlarmClock,
      children: [
        ...reminderChoices().map((c) => ({ label: c.label, hint: c.hint, onSelect: () => o.run(async () => o.note(await remindFromMenu(o.kind, o.id, c.when))) })),
        { label: "Personnalisé", icon: CalendarClock, sep: true, onSelect: o.remindCustom },
      ],
    },
    { label: o.pinned ? "Désépingler" : "Épingler pour tout le monde", icon: o.pinned ? PinOff : Pin, kbd: "P", hidden: !o.canPin, onSelect: () => o.run(() => (o.kind === "message" ? pinMessage(o.id, !o.pinned) : pinChatMessage(o.id, !o.pinned))) },
    { label: "Marquer comme non lu", icon: EyeOff, kbd: "U", onSelect: () => o.run(o.markUnread) },
    { label: "Partager par e-mail", icon: Mail, onSelect: () => shareByMail(full, o.id) },
    {
      label: "Traduction",
      icon: Languages,
      hidden: !full,
      children: [
        { label: `Traduire en ${(LANGS.find(([c]) => c === target)?.[1] ?? "français").toLowerCase()}`, icon: Languages, onSelect: () => translate(full) },
        {
          label: "Paramètres de traduction",
          icon: Settings2,
          children: LANGS.map(([code, name]) => ({
            label: name,
            checked: code === target,
            onSelect: () => {
              try {
                localStorage.setItem(TRANSLATE_KEY, code);
              } catch {}
              o.note(`Les messages seront traduits en ${name.toLowerCase()}.`);
            },
          })),
        },
      ],
    },
    { label: "Créer une tâche", icon: ListTodo, onSelect: o.createTask },
    ...o.extra.map((e, i) => (i === 0 ? { ...e, sep: true } : e)),
  ];
}

/** Rangée de réactions rapides en tête du menu (« … » et clic droit). */
function QuickRow({ messageId, close }: { messageId: string; close: () => void }) {
  const quick = useQuickReactions();
  return (
    <div className="flex items-center justify-between gap-1 border-b border-line px-2 pb-1">
      {quick.map((e) => (
        <button key={e} type="button" onClick={() => { reactTo(messageId, e); close(); }} className="flex h-9 w-9 items-center justify-center rounded-md hover:scale-110 hover:bg-paper" aria-label={`Réagir avec ${e}`}>
          <Emoji e={e} size={24} />
        </button>
      ))}
    </div>
  );
}

/** Réaction (avec mémorisation dans « Récent ») : la liste des réactions du message écoute cet événement. */
function reactTo(messageId: string, emoji: string) {
  pushRecentEmoji(emoji);
  window.dispatchEvent(new CustomEvent<ReactEventDetail>(REACT_EVENT, { detail: { messageId, emoji } }));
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
  onQuote,
  items,
  align = "right",
}: {
  messageId: string;
  canReact: boolean;
  canEdit: boolean;
  onEdit: () => void;
  onQuote?: () => void;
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
      {onQuote && (
        <button type="button" onClick={onQuote} className={`${btn} hidden sm:flex`} aria-label="Citer" title="Citer (Q)">
          <Quote size={16} strokeWidth={2} aria-hidden />
        </button>
      )}
      {canEdit && (
        <button type="button" onClick={onEdit} className={`${btn} hidden sm:flex`} aria-label="Modifier" title="Modifier">
          <Pencil size={16} strokeWidth={2} aria-hidden />
        </button>
      )}
      {/* Comme dans Teams (lot H) : pas de réactions en tête du menu « … » sur ordinateur, elles sont déjà dans la barre
          de survol ; sur téléphone, où la barre n'affiche pas les réactions, elles restent en tête du menu. Le clic droit les garde. */}
      <MoreMenu items={items} align={align} header={canReact ? (close) => <div className="sm:hidden"><QuickRow messageId={messageId} close={close} /></div> : undefined} />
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
              setError(errorText(e, "Annulation impossible."));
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
function EditBox({ id, source, mentions, onSave, onCancel, children, post = false }: {
  id: string;
  source: NonNullable<EditSource>;
  mentions?: MentionItem[];
  onSave: (html: string) => Promise<{ error?: string } | undefined | void>;
  onCancel: () => void;
  children?: React.ReactNode;
  /** Publication de canal : présentation de la carte « Nouvelle publication » (lot G), comme dans Teams. */
  post?: boolean;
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
        setError(errorText(e, "Enregistrement impossible."));
      }
    });
  if (post)
    return (
      <div className="mt-1 rounded-md border border-line bg-white shadow-[0_1px_4px_rgba(0,0,0,0.14)]">
        {children}
        <div className="px-1 pt-1">
          <RichEditor id={`edit-${id}`} handleRef={editor} initialHtml={source.html} items={mentions} placeholder="Taper un message" onSubmit={save} autoFocus toolbar minHeight={100} />
        </div>
        {source.gifs.length > 0 && <p className="px-4 text-xs text-muted">Le GIF du message est conservé.</p>}
        {error && <p className="px-4 text-xs text-red-700">{error}</p>}
        <div className="flex items-center gap-1 px-3 pb-3 pt-1">
          <EmojiButton onPick={(e) => editor.current?.insertText(e)} align="left" iconSize={20} />
          <button type="button" className="btn btn-ghost ml-auto h-8 px-3" onClick={onCancel}>Annuler</button>
          <button type="button" className="btn btn-primary h-8 min-w-[6.5rem] rounded px-3" disabled={pending} onClick={save}>Enregistrer</button>
        </div>
      </div>
    );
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
    try { await fn(); } catch (e) { setError(errorText(e, "Action impossible.")); }
  });
  const [note, setNote] = useState<React.ReactNode>(null);
  const [customReminder, setCustomReminder] = useState(false);
  const { rightClickActions } = usePrefs();
  const items = messageMenu({
    kind: "message",
    id,
    text,
    subject,
    author,
    date,
    mine,
    canEdit: canEdit && !!source,
    canDelete,
    canPin,
    pinned,
    saved,
    copied,
    hasCopies,
    edit: () => { setSubj(subject ?? ""); setEditing(true); },
    forward: () => setForwarding(true),
    copyLink: () => { void navigator.clipboard?.writeText(messageLink(id)).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1500); }); },
    remindCustom: () => { setCustomReminder(true); setReminding(true); },
    note: (t) => { setNote(t); setTimeout(() => setNote(null), typeof t === "string" ? 2500 : 6000); },
    run,
    markUnread: () => markChannelMessageUnread(id),
    createTask: () => run(async () => router.push((await createTaskFromMessage("message", id)).href)),
    extra: [
      { label: "Sélectionner", icon: CheckSquare, onSelect: () => startSelection("message", id) },
      { label: "Copier le texte", icon: Copy, hidden: !text && !subject, onSelect: () => void navigator.clipboard?.writeText([subject, text].filter(Boolean).join("\n\n")) },
      { label: following ? "Ne plus suivre la conversation" : "Suivre la conversation", icon: following ? BellOff : Bell, hidden: !followable, onSelect: () => run(() => setThreadFollow(id, !following)) },
    ],
  });
  const quote = () => quoteMessage(author, [subject, text].filter(Boolean).join("\n\n"), date, threadOf(id), id);
  return (
    <ContextArea items={items} className="min-w-0 flex-1" nativeOn="a, img, video, input, textarea, [contenteditable=true]" header={canReact ? (close) => <QuickRow messageId={id} close={close} /> : undefined} label="Actions du message">
      <div className="flex items-start justify-between gap-2">
        <span className="flex min-w-0 items-start gap-2">
          {/* Case de sélection (mode « Sélectionner ») : vide hors sélection, elle ne doit pas décaler le nom. */}
          <span className="pt-0.5 empty:hidden"><SelectBox kind="message" id={id} /></span>
          {meta}
        </span>
        <div className={`${rightClickActions ? "sm:hidden" : ""} opacity-100 transition sm:absolute sm:-top-4 sm:right-3 sm:z-20 sm:opacity-0 sm:focus-within:opacity-100 sm:group-hover/msg:opacity-100 [&:has([aria-expanded=true])]:opacity-100 sm:[&:has([aria-expanded=true])]:z-40`}>
          <MessageToolbar
            messageId={id}
            canReact={canReact}
            canEdit={canEdit && !!source}
            onEdit={() => { setSubj(subject ?? ""); setEditing(true); }}
            onQuote={text || subject ? quote : undefined}
            items={items}
          />
        </div>
      </div>
      {error && <p className="text-xs text-red-700">{error}</p>}
      {note && <p role="status" className="text-xs text-navy">{note}</p>}
      {forwarding && <ForwardDialog source={{ kind: "message", id }} onClose={() => setForwarding(false)} />}
      {reminding && <div className="relative"><ReminderPicker kind="message" id={id} custom={customReminder} onClose={() => { setReminding(false); setCustomReminder(false); }} /></div>}
      {editing && source ? (
        <EditBox id={id} source={source} mentions={mentions} post={isRoot} onCancel={() => setEditing(false)} onSave={(html) => editMessage(id, html, isRoot ? subj : undefined, hasCopies && applyCopies)}>
          {isRoot && <input className="block w-full border-b border-line bg-transparent px-4 py-3 text-[18px] outline-none placeholder:text-muted" value={subj} onChange={(e) => setSubj(e.target.value)} placeholder="Ajouter un objet" aria-label="Objet" required />}
          {hasCopies && (
            <label className="flex items-center gap-2 border-b border-line px-4 py-2 text-xs">
              <input type="checkbox" checked={applyCopies} onChange={(e) => setApplyCopies(e.target.checked)} />
              Appliquer aussi aux copies dans les autres canaux
            </label>
          )}
        </EditBox>
      ) : (
        children
      )}
    </ContextArea>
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
  const [customReminder, setCustomReminder] = useState(false);
  const [note, setNote] = useState<React.ReactNode>(null);
  const { rightClickActions } = usePrefs();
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
    try { await fn(); } catch (e) { setError(errorText(e, "Action impossible.")); }
  });
  if (editing && source)
    return (
      <div className="w-full max-w-[560px] rounded-lg bg-white p-2 shadow-sm">
        <EditBox id={id} source={source} onCancel={() => setEditing(false)} onSave={(html) => editChatMessage(id, html)} />
      </div>
    );
  const n = readBy?.names.length ?? 0;
  const items = messageMenu({
    kind: "chat",
    id,
    text,
    author,
    date,
    mine,
    canEdit: mine && !!source,
    canDelete: mine,
    canPin: true,
    pinned,
    saved,
    copied,
    edit: () => setEditing(true),
    forward: () => setForwarding(true),
    copyLink: () => { void navigator.clipboard?.writeText(messageLink(id)).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1500); }); },
    remindCustom: () => { setCustomReminder(true); setReminding(true); },
    note: (t) => { setNote(t); setTimeout(() => setNote(null), typeof t === "string" ? 2500 : 6000); },
    run,
    markUnread: () => {
      keptUnread.add(conversationId);
      return markConversationUnread(conversationId, id);
    },
    createTask: () => run(async () => router.push((await createTaskFromMessage("chat", id)).href)),
    extra: [
      { label: "Sélectionner", icon: CheckSquare, onSelect: () => startSelection("chat", id) },
      { label: "Copier le texte", icon: Copy, hidden: !text, onSelect: () => void navigator.clipboard?.writeText(text) },
      { label: `Lu par ${n} membre${n > 1 ? "s" : ""} sur ${readBy?.total ?? 0}`, icon: Eye, hidden: !readBy, onSelect: () => setReaders(true) },
    ],
  });
  return (
    <ContextArea items={items} className={`group/bubble flex items-end gap-1.5 ${mine ? "justify-end" : ""}`} nativeOn="a, img, video, input, textarea, [contenteditable=true]" header={(close) => <QuickRow messageId={id} close={close} />} label="Actions du message">
      <span className="self-center empty:hidden"><SelectBox kind="chat" id={id} /></span>
      <div className={`relative flex min-w-0 items-start gap-1 ${mine ? "flex-row-reverse" : ""}`}>
        {children}
        {/* Barre de survol au-dessus de la bulle, alignée à droite, sans masquer le nom ni l'heure (ligne au-dessus de la bulle). */}
        <div className={`${rightClickActions ? "sm:hidden" : ""} flex shrink-0 items-center opacity-100 transition sm:absolute sm:bottom-full sm:right-0 sm:z-20 sm:pointer-events-none sm:opacity-0 sm:focus-within:pointer-events-auto sm:focus-within:opacity-100 sm:group-hover/bubble:pointer-events-auto sm:group-hover/bubble:opacity-100 [&:has([aria-expanded=true])]:pointer-events-auto [&:has([aria-expanded=true])]:opacity-100 sm:[&:has([aria-expanded=true])]:z-40 ${header ? "sm:pb-5" : "sm:pb-0.5"}`}>
          <MessageToolbar
            messageId={id}
            canReact
            canEdit={mine && !!source}
            onEdit={() => setEditing(true)}
            onQuote={text ? () => quoteMessage(author, text, date, undefined, id) : undefined}
            align={mine ? "right" : "left"}
            items={items}
          />
        </div>
        {reminding && <ReminderPicker kind="chat" id={id} custom={customReminder} align={mine ? "right" : "left"} onClose={() => { setReminding(false); setCustomReminder(false); }} />}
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
      {note && <p role="status" className="text-xs text-navy">{note}</p>}
    </ContextArea>
  );
}
