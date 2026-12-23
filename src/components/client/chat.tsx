"use client";

import { Avatar } from "@/components/ui";

import { createContext, useActionState, useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore, useTransition } from "react";
import Link from "next/link";
import { useRouter, useSelectedLayoutSegment } from "next/navigation";
import {
  addConversationMembers,
  leaveConversation,
  markAllConversationsRead,
  markConversationRead,
  markConversationUnread,
  renameConversation,
  sendChatMessage,
  openConversation,
} from "@/lib/actions";
import { formatBytes } from "@/lib/utils";
import { IconX } from "@/components/icons";
import { PollDialog } from "@/components/client/poll";
import { GifPreview, type Gif } from "@/components/client/expression-picker";
import { messageHtml, RichEditor, type MentionItem, type RichEditorHandle } from "@/components/client/rich-editor";
import { editLastOwn, MoreMenu, QUOTE_EVENT } from "@/components/client/message-actions";
import { FOCUS_COMPOSER_EVENT } from "@/components/client/message-shortcuts";
import { PhotoUpload } from "@/components/client/photo-upload";
import { ComposerActions, ComposerHint, useFileDrop } from "@/components/client/composer-bar";
import { useTypingPing } from "@/components/client/lotb";
import { ScheduleBanner, useScheduledEdit } from "@/components/client/schedule";
import { cancelScheduled, hideConversation, scheduleMessage, setConversationMuted, setConversationPinned } from "@/lib/lotb-actions";
import { ArrowDown, ArrowUp, Bell, BellOff, CalendarPlus, CheckCheck, ChevronsUp, Eye, EyeOff, FilePen, FolderInput, FolderMinus, FolderPlus, Link2, LogOut, MessageCircle, Pencil, Settings2, Star, StarOff, Trash2, UserPlus, Users } from "lucide-react";
import { ContextArea, type MenuItem } from "@/components/client/menu";
import { createSection, deleteSection, moveConversationToSection, moveSection, renameSection } from "@/lib/list-actions";
import { ListSearch, useDomFilter } from "@/components/client/list-filter";
import { safely } from "@/components/client/toast";
import { errorText } from "@/lib/user-error";

/** Sur mobile : liste OU conversation ouverte. Sur ordinateur : les deux côte à côte. */
export function ConversationShell({ panel, children }: { panel: React.ReactNode; children: React.ReactNode }) {
  const segment = useSelectedLayoutSegment();
  const open = segment !== null;
  return (
    <div className="flex min-h-0 flex-1">
      <aside className={`${open ? "hidden md:flex" : "flex"} w-full shrink-0 flex-col border-r border-line bg-panel md:w-[320px]`}>{panel}</aside>
      <section className={`${open ? "flex" : "hidden md:flex"} min-w-0 flex-1 flex-col`}>{children}</section>
      {/* Téléphone, liste des conversations : bouton rond « Nouveau message » en bas à droite, comme Teams mobile. */}
      {!open && (
        <Link
          href="/conversations/new"
          aria-label="Nouveau message"
          title="Nouveau message"
          className="fixed bottom-[calc(3.5rem+1rem+env(safe-area-inset-bottom))] right-4 z-30 flex h-14 w-14 items-center justify-center rounded-full bg-navy text-white shadow-lg shadow-navy/30 active:scale-95 md:hidden"
        >
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 4H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-6" /><path d="M17.5 3.5a2.1 2.1 0 0 1 3 3L12 15l-4 1 1-4Z" /></svg>
        </Link>
      )}
    </div>
  );
}

/**
 * Marque la conversation comme lue à l'affichage et à chaque nouveau message,
 * seulement quand l'onglet est visible : les confirmations de lecture (« Vu ») restent exactes.
 */
export function MarkRead({ conversationId, lastId }: { conversationId: string; lastId: string | null }) {
  useEffect(() => {
    if (!lastId) return;
    const mark = () => { if (document.visibilityState === "visible") markConversationRead(conversationId).catch(() => {}); };
    mark();
    document.addEventListener("visibilitychange", mark);
    return () => document.removeEventListener("visibilitychange", mark);
  }, [conversationId, lastId]);
  return null;
}

/** Sections personnelles connues de la liste (pour le menu « Déplacer vers une section »). */
export type ListSection = { id: string; name: string };
const SectionsContext = createContext<ListSection[]>([]);
type ListMode = "unread" | "mentions" | "muted" | null;
const MODES: { key: Exclude<ListMode, null>; label: string; empty: string }[] = [
  { key: "unread", label: "Non lus", empty: "Aucune conversation non lue." },
  { key: "mentions", label: "@Mentions", empty: "Aucune mention non lue." },
  { key: "muted", label: "En sourdine", empty: "Aucune conversation en sourdine." },
];
const DRAG_TYPE = "application/x-isoteams-conversation";

/**
 * Liste des conversations : filtres rapides (un seul actif), filtre texte (Ctrl+Maj+F), menu de la liste,
 * glisser-déposer d'une conversation vers une section (ordinateur).
 */
export function ConversationListTools({ hasUnread, sections, children }: { hasUnread: boolean; sections: ListSection[]; children: React.ReactNode }) {
  const [mode, setMode] = useState<ListMode>(null);
  const [query, setQuery] = useState("");
  const [creating, setCreating] = useState(false);
  const [pending, start] = useTransition();
  const [empty, setEmpty] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const router = useRouter();
  useDomFilter(
    root,
    query,
    (row) => (mode === "unread" ? row.hasAttribute("data-unread") : mode === "mentions" ? row.hasAttribute("data-mention") : mode === "muted" ? row.hasAttribute("data-muted") : true),
    mode,
  );
  // Message « aucune conversation » quand le filtre ne laisse rien.
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const check = () => setEmpty((mode !== null || query.trim() !== "") && ![...el.querySelectorAll<HTMLElement>("[data-row]")].some((r) => !r.hidden));
    const t = window.setTimeout(check, 0);
    const obs = new MutationObserver(check);
    obs.observe(el, { childList: true, subtree: true, attributes: true, attributeFilter: ["hidden"] });
    return () => {
      window.clearTimeout(t);
      obs.disconnect();
    };
  }, [mode, query]);

  // Raccourcis de Teams : Maj+Échap marque tout comme lu, Alt+Q replie toutes les sections.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && e.shiftKey && !e.ctrlKey && !e.altKey) {
        e.preventDefault();
        start(async () => void (await safely(() => markAllConversationsRead())));
      } else if (e.altKey && !e.ctrlKey && (e.code === "KeyQ" || e.key.toLowerCase() === "q")) {
        e.preventDefault();
        collapseAllGroups();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);
  const dropZone = (e: React.DragEvent) => (e.target as HTMLElement).closest<HTMLElement>("[data-drop-section]");
  return (
    <SectionsContext.Provider value={sections}>
      <ListSearch value={query} onChange={setQuery} placeholder="Filtrer par nom" />
      <div className="flex flex-wrap items-center gap-1.5 px-4 pb-2">
        {MODES.map((m) => (
          <button
            key={m.key}
            type="button"
            onClick={() => setMode(mode === m.key ? null : m.key)}
            aria-pressed={mode === m.key}
            className={`h-6 rounded-full border px-2.5 text-xs transition ${mode === m.key ? "border-navy bg-navy text-white" : "border-line bg-transparent hover:border-text/40"}`}
          >
            {m.label}
          </button>
        ))}
        <span className="ml-auto flex items-center">
          {hasUnread && (
            <button type="button" disabled={pending} onClick={() => start(async () => void (await safely(() => markAllConversationsRead())))} className="mr-1 text-xs text-navy hover:underline disabled:opacity-50" title="Tout marquer comme lu">
              Tout lu
            </button>
          )}
          <MoreMenu
            label="Options de la liste"
            items={[
              { label: "Tout marquer comme lu", icon: CheckCheck, kbd: "Maj+Échap", onSelect: () => start(async () => void (await safely(() => markAllConversationsRead()))) },
              { label: "Réduire toutes les sections", icon: ChevronsUp, kbd: "Alt+Q", onSelect: collapseAllGroups },
              { label: "Nouvelle section", icon: FolderPlus, sep: true, onSelect: () => setCreating(true) },
              { label: "Brouillons", icon: FilePen, onSelect: () => router.push("/brouillons") },
              { label: "Paramètres de la liste", icon: Settings2, onSelect: () => router.push("/compte#liste") },
            ]}
          />
        </span>
      </div>
      {creating && (
        <SectionNameForm
          initial=""
          submitLabel="Créer"
          onCancel={() => setCreating(false)}
          onSubmit={async (name) => {
            const r = await createSection(name);
            if (!r.error) setCreating(false);
            return r.error ?? null;
          }}
        />
      )}
      {empty && <p className="px-4 py-6 text-sm text-muted">{query.trim() ? "Aucune conversation ne correspond." : MODES.find((m) => m.key === mode)?.empty}</p>}
      <div
        ref={root}
        className="[&_[data-drop-over]]:bg-navy/5 [&_[data-drop-over]]:outline-dashed [&_[data-drop-over]]:outline-1 [&_[data-drop-over]]:outline-navy/40"
        onDragStart={(e) => {
          const row = (e.target as HTMLElement).closest<HTMLElement>("[data-conv-id]");
          if (row) e.dataTransfer.setData(DRAG_TYPE, row.dataset.convId!);
        }}
        onDragOver={(e) => {
          const z = dropZone(e);
          if (!z || !e.dataTransfer.types.includes(DRAG_TYPE)) return;
          e.preventDefault();
          e.dataTransfer.dropEffect = "move";
          root.current?.querySelectorAll("[data-drop-over]").forEach((x) => x !== z && x.removeAttribute("data-drop-over"));
          z.setAttribute("data-drop-over", "");
        }}
        onDragLeave={(e) => {
          const z = dropZone(e);
          if (z && !z.contains(e.relatedTarget as Node)) z.removeAttribute("data-drop-over");
        }}
        onDrop={(e) => {
          const z = dropZone(e);
          root.current?.querySelectorAll("[data-drop-over]").forEach((x) => x.removeAttribute("data-drop-over"));
          const id = e.dataTransfer.getData(DRAG_TYPE);
          if (!z || !id) return;
          e.preventDefault();
          start(async () => void (await safely(() => moveConversationToSection(id, z.dataset.dropSection || null))));
        }}
      >
        {children}
      </div>
    </SectionsContext.Provider>
  );
}

const GROUPS_EVENT = "isoteams:list-groups";

/** Replie tous les groupes de la liste affichés (Alt+Q). */
function collapseAllGroups() {
  for (const el of document.querySelectorAll<HTMLElement>("[data-group-key]")) {
    try {
      localStorage.setItem(el.dataset.groupKey!, "closed");
    } catch {}
  }
  window.dispatchEvent(new Event(GROUPS_EVENT));
}
const subscribeGroups = (fn: () => void) => {
  window.addEventListener(GROUPS_EVENT, fn);
  return () => window.removeEventListener(GROUPS_EVENT, fn);
};

/**
 * Groupe repliable de la liste (Favoris, une section personnelle, Conversations, En sourdine).
 * État replié gardé sur l'appareil ; ouvert de force pendant un filtre. dropSection : cible du glisser-déposer
 * ("" = liste générale, sinon identifiant de section ; absent = pas de dépôt).
 */
export function ListGroup({ storageKey, title, dropSection, defaultOpen = true, children }: { storageKey: string; title: React.ReactNode; dropSection?: string; defaultOpen?: boolean; children: React.ReactNode }) {
  const key = `isoteams:list-group:${storageKey}`;
  const stored = useSyncExternalStore(
    subscribeGroups,
    () => {
      try {
        return localStorage.getItem(key);
      } catch {
        return null;
      }
    },
    () => null,
  );
  const open = stored ? stored === "open" : defaultOpen;
  const toggle = () => {
    try {
      localStorage.setItem(key, open ? "closed" : "open");
    } catch {}
    window.dispatchEvent(new Event(GROUPS_EVENT));
  };
  return (
    <div data-group data-group-key={key} {...(dropSection !== undefined ? { "data-drop-section": dropSection } : {})} className="rounded-md">
      <div className="flex items-center gap-1 px-2 pb-1 pt-3 text-[14px] font-semibold text-text/80">
        <button type="button" onClick={toggle} aria-expanded={open} className="flex shrink-0 items-center rounded px-0.5 hover:text-text" aria-label={open ? "Replier" : "Déplier"}>
          <span className={`inline-block w-2 transition ${open ? "rotate-90" : ""}`}>›</span>
        </button>
        <div className="min-w-0 flex-1 cursor-pointer" onClick={(e) => (e.target as HTMLElement).closest("button,input,form,[role=menu]") || toggle()}>{title}</div>
      </div>
      <ul data-body hidden={!open} className="space-y-px">{children}</ul>
    </div>
  );
}

/** Saisie du nom d'une section (création ou renommage). */
export function SectionNameForm({ initial, submitLabel, onSubmit, onCancel }: { initial: string; submitLabel: string; onSubmit: (name: string) => Promise<string | null>; onCancel: () => void }) {
  const [name, setName] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <form
      className="mx-3 mb-2 space-y-1"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => setError(await onSubmit(name)));
      }}
    >
      <div className="flex gap-1.5">
        <input
          autoFocus
          value={name}
          maxLength={40}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => e.key === "Escape" && onCancel()}
          placeholder="Nom de la section"
          aria-label="Nom de la section"
          className="input h-8 min-w-0 flex-1 text-[13px]"
        />
        <button className="btn btn-primary h-8 px-3 text-xs" disabled={pending || !name.trim()}>{submitLabel}</button>
        <button type="button" className="btn btn-ghost h-8 px-2 text-xs" onClick={onCancel}>Annuler</button>
      </div>
      {error && <p className="text-xs text-red-700">{error}</p>}
    </form>
  );
}

/** En-tête d'une section personnelle : nom, nombre de non-lus, menu (renommer, monter, descendre, supprimer). */
export function SectionHeader({ id, name, count, first, last }: { id: string; name: string; count: number; first: boolean; last: boolean }) {
  const [editing, setEditing] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [, start] = useTransition();
  if (editing)
    return (
      <div className="normal-case tracking-normal">
        <SectionNameForm
          initial={name}
          submitLabel="Renommer"
          onCancel={() => setEditing(false)}
          onSubmit={async (n) => {
            const r = await renameSection(id, n);
            if (!r.error) setEditing(false);
            return r.error ?? null;
          }}
        />
      </div>
    );
  return (
    <span className="flex items-center gap-1">
      <span className="min-w-0 flex-1 truncate">{name}</span>
      {count > 0 && <span className="shrink-0 rounded-full bg-coral px-1.5 text-[10.5px] font-bold normal-case text-white">{count}</span>}
      {confirm ? (
        <span className="flex items-center gap-1 normal-case tracking-normal">
          <button type="button" className="rounded px-1.5 text-[11px] text-red-700 hover:bg-red-50" onClick={() => start(async () => void (await safely(() => deleteSection(id))))}>Supprimer</button>
          <button type="button" className="rounded px-1.5 text-[11px] hover:bg-paper" onClick={() => setConfirm(false)}>Annuler</button>
        </span>
      ) : (
        <span className="normal-case tracking-normal">
          <MoreMenu
            label={`Options de la section ${name}`}
            items={[
              { label: "Renommer", icon: Pencil, onSelect: () => setEditing(true) },
              { label: "Monter", icon: ArrowUp, hidden: first, onSelect: () => start(async () => void (await safely(() => moveSection(id, "up")))) },
              { label: "Descendre", icon: ArrowDown, hidden: last, onSelect: () => start(async () => void (await safely(() => moveSection(id, "down")))) },
              { label: "Supprimer la section", icon: Trash2, danger: true, sep: true, onSelect: () => setConfirm(true) },
            ]}
          />
        </span>
      )}
    </span>
  );
}

type ConvMenuOpts = {
  conversationId: string;
  unread: boolean;
  pinned?: boolean;
  muted?: boolean;
  sectionId?: string | null;
  isGroup?: boolean;
  sections: ListSection[];
  start: (fn: () => Promise<unknown>) => void;
};

const copyConversationLink = (id: string) => void navigator.clipboard?.writeText(new URL(`/conversations/${id}`, window.location.origin).toString());

/** « Déplacer vers la section » (sous-menu), partagé par la liste et l'en-tête. */
function sectionItems(o: ConvMenuOpts): MenuItem {
  return {
    label: "Déplacer vers la section",
    icon: FolderInput,
    hidden: o.sections.length === 0,
    children: [
      ...o.sections.map((s) => ({ label: s.name, checked: s.id === o.sectionId, onSelect: () => o.start(() => moveConversationToSection(o.conversationId, s.id)) })),
      { label: "Retirer de la section", icon: FolderMinus, sep: true, hidden: !o.sectionId, onSelect: () => o.start(() => moveConversationToSection(o.conversationId, null)) },
    ],
  };
}

const leaveItem = (o: ConvMenuOpts): MenuItem => ({
  label: "Quitter",
  icon: LogOut,
  danger: true,
  sep: true,
  hidden: !o.isGroup,
  onSelect: () => {
    if (window.confirm("Quitter cette conversation ? Vous ne recevrez plus ses messages.")) o.start(() => leaveConversation(o.conversationId));
  },
});

/** Menu d'une conversation dans la liste (« … », clic droit, appui long). */
function conversationRowItems(o: ConvMenuOpts): MenuItem[] {
  return [
    o.unread
      ? { label: "Marquer comme lu", icon: Eye, onSelect: () => o.start(() => markConversationRead(o.conversationId)) }
      : { label: "Marquer comme non lu", icon: EyeOff, onSelect: () => o.start(() => markConversationUnread(o.conversationId)) },
    // Vocabulaire de Teams (lot G) : « Favoris » plutôt qu'« Épinglées ».
    { label: o.pinned ? "Retirer des favoris" : "Ajouter aux favoris", icon: o.pinned ? StarOff : Star, onSelect: () => o.start(() => setConversationPinned(o.conversationId, !o.pinned)) },
    sectionItems(o),
    { label: o.muted ? "Activer le son" : "Désactiver le son", icon: o.muted ? Bell : BellOff, onSelect: () => o.start(() => setConversationMuted(o.conversationId, !o.muted)) },
    { label: "Copier le lien", icon: Link2, onSelect: () => copyConversationLink(o.conversationId) },
    leaveItem(o),
    { label: "Masquer", icon: EyeOff, sep: !o.isGroup, onSelect: () => o.start(() => hideConversation(o.conversationId)) },
  ];
}

/** Ligne de la liste avec son menu « … » et le même menu au clic droit (lot D2). */
export function ConversationRowMenu({
  conversationId,
  unread,
  pinned = false,
  muted = false,
  sectionId = null,
  isGroup = false,
  children,
}: {
  conversationId: string;
  unread: boolean;
  pinned?: boolean;
  muted?: boolean;
  sectionId?: string | null;
  isGroup?: boolean;
  children?: React.ReactNode;
}) {
  const [, startT] = useTransition();
  const start = (fn: () => Promise<unknown>) => startT(async () => { await safely(fn); });
  const sections = useContext(SectionsContext);
  const items = conversationRowItems({ conversationId, unread, pinned, muted, sectionId, isGroup, sections, start });
  return (
    <ContextArea items={items} label="Options de la conversation">
      {children}
      <div className="absolute right-1 top-1.5 opacity-100 sm:opacity-0 sm:group-hover/row:opacity-100 sm:focus-within:opacity-100 [&:has([aria-expanded=true])]:opacity-100">
        <MoreMenu label="Options de la conversation" items={items} />
      </div>
    </ContextArea>
  );
}

/** « … » de l'en-tête d'une conversation (lot D2). */
export function ConversationHeaderMenu({
  conversationId,
  isGroup,
  muted,
  sectionId,
  sections,
  members,
  meId,
}: {
  conversationId: string;
  isGroup: boolean;
  muted: boolean;
  sectionId: string | null;
  sections: ListSection[];
  members: { id: string; name: string }[];
  meId: string;
}) {
  const [, startT] = useTransition();
  const start = (fn: () => Promise<unknown>) => startT(async () => { await safely(fn); });
  const router = useRouter();
  const o: ConvMenuOpts = { conversationId, unread: false, muted, sectionId, isGroup, sections, start };
  const items: MenuItem[] = [
    {
      label: "Participants",
      icon: Users,
      children: [
        ...members.map((m) => ({ label: m.id === meId ? `${m.name} (vous)` : m.name, icon: MessageCircle, onSelect: m.id === meId ? undefined : () => router.push(`/conversations/new?avec=${m.id}`) })),
        { label: isGroup ? "Ajouter des personnes" : "Créer un groupe avec cette personne", icon: UserPlus, sep: true, onSelect: () => router.push(`/conversations/${conversationId}?details=1`) },
      ],
    },
    { label: "Marquer comme non lu", icon: EyeOff, onSelect: () => start(async () => { await markConversationUnread(conversationId); router.push("/conversations"); }) },
    // Agenda en écriture (lot C6) : ouvre « Nouvelle réunion » avec les membres de la conversation.
    { label: "Planifier une réunion", icon: CalendarPlus, onSelect: () => router.push(`/agenda?${new URLSearchParams({ nouvelle: "1", avec: members.filter((m) => m.id !== meId).map((m) => m.id).join(",") })}`) },
    sectionItems(o),
    { label: muted ? "Réactiver les notifications" : "Mettre en sourdine", icon: muted ? Bell : BellOff, onSelect: () => start(() => setConversationMuted(conversationId, !muted)) },
    { label: "Copier le lien", icon: Link2, onSelect: () => copyConversationLink(conversationId) },
    leaveItem(o),
  ];
  return <MoreMenu label="Autres options de la conversation" items={items} />;
}

export function ChatComposer({ conversationId, mentions, placeholder }: { conversationId: string; mentions: MentionItem[]; placeholder: string }) {
  const router = useRouter();
  const [polling, setPolling] = useState(false);
  const [empty, setEmpty] = useState(true);
  const [gif, setGif] = useState<Gif | null>(null);
  const [format, setFormat] = useState(false);
  const [important, setImportant] = useState(false);
  const [files, setFiles] = useState<File[]>([]);
  const [scheduleAt, setScheduleAt] = useState<Date | null>(null);
  // « Modifier » un message planifié : texte et date reviennent ici, l'envoi remplace l'ancien.
  const sched = useScheduledEdit({ conversationId }, (d) => {
    editor.current?.setContent(d.html);
    setEmpty(false);
    setImportant(d.important);
    setScheduleAt(new Date(d.sendAt) > new Date(Date.now() + 60_000) ? new Date(d.sendAt) : null);
  });
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const editor = useRef<RichEditorHandle>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const canSend = (!empty || !!gif || files.length > 0) && !pending;
  const ping = useTypingPing(conversationId);
  const drop = useFileDrop((added) => setFiles((cur) => [...cur, ...added].slice(0, 10)));
  // « Répondre avec une citation » depuis le menu d'un message.
  useEffect(() => {
    const on = (ev: Event) => {
      const d = (ev as CustomEvent<{ html: string; threadId?: string }>).detail;
      if (!d.threadId) editor.current?.insertQuote(d.html);
    };
    const focus = () => editor.current?.focus();
    window.addEventListener(QUOTE_EVENT, on);
    window.addEventListener(FOCUS_COMPOSER_EVENT, focus);
    return () => {
      window.removeEventListener(QUOTE_EVENT, on);
      window.removeEventListener(FOCUS_COMPOSER_EVENT, focus);
    };
  }, []);

  function reset() {
    editor.current?.clear();
    setEmpty(true);
    setGif(null);
    setImportant(false);
    setFiles([]);
    setScheduleAt(null);
  }

  function send() {
    if (!canSend) return;
    const html = messageHtml(editor.current?.getHTML() ?? "", gif ? [gif.url] : []);
    setError(null);
    if (scheduleAt) {
      if (files.length) return setError("Les pièces jointes ne peuvent pas être planifiées. Retirez-les ou envoyez maintenant.");
      start(async () => {
        const res = await scheduleMessage({ conversationId }, { html, sendAt: scheduleAt.toISOString(), important, replaceId: sched.editingId });
        if (res.error) setError(res.error);
        else {
          reset();
          sched.done();
        }
      });
      return;
    }
    if (files.length) {
      start(async () => {
        const fd = new FormData();
        fd.set("conversationId", conversationId);
        fd.set("html", html);
        if (important) fd.set("important", "1");
        files.forEach((f) => fd.append("files", f));
        const res = await fetch("/api/chat-upload", { method: "POST", body: fd });
        if (!res.ok) setError((await res.json().catch(() => ({}))).error ?? "L’envoi a échoué.");
        else {
          if (sched.editingId) {
            void cancelScheduled(sched.editingId);
            sched.done();
          }
          reset();
          router.refresh();
        }
      });
      return;
    }
    const before = { gif, important, typed: editor.current?.getHTML() ?? "" };
    // Envoi immédiat à l'écran (la zone se vide tout de suite) ; en cas d'échec, le texte tapé revient
    // dans la zone et dans le brouillon (audit du 23/12/2026 : il était perdu).
    const restore = (message: string) => {
      setError(message);
      if (before.typed) {
        editor.current?.setContent(before.typed);
        setEmpty(false);
      }
      setGif(before.gif);
      setImportant(before.important);
    };
    const replaced = sched.editingId;
    reset();
    start(async () => {
      try {
        const res = await sendChatMessage(conversationId, html, before.important);
        if (res?.error) return restore(res.error);
        // Message planifié modifié puis envoyé tout de suite : l'ancienne planification est annulée après l'envoi.
        if (replaced) {
          sched.done();
          void cancelScheduled(replaced);
        }
      } catch (e) {
        restore(errorText(e, "Le message n’est pas parti. Vérifiez la connexion et réessayez."));
      }
    });
  }

  return (
    <div {...drop.handlers} className={`group/composer rounded-md border bg-white focus-within:border-b-2 focus-within:border-b-navy ${drop.dragging ? "border-navy ring-2 ring-navy/30" : important ? "border-red-300" : "border-line"}`}>
      {important && <p className="border-b border-red-100 bg-red-50 px-3 py-1 text-[11px] font-bold uppercase tracking-wide text-red-700">Important !</p>}
      {drop.dragging && <p className="border-b border-line bg-navy-50 px-3 py-1 text-xs text-navy">Déposez les fichiers pour les joindre</p>}
      {scheduleAt && <ScheduleBanner at={scheduleAt} onCancel={() => setScheduleAt(null)} />}
      <div className={format ? "" : "flex items-end"}>
        <div className={format ? "" : "min-w-0 flex-1"}>
          <RichEditor id={`chat-${conversationId}`} handleRef={editor} items={mentions} placeholder={placeholder} onSubmit={send} onEmptyChange={(e) => { setEmpty(e); if (!e) ping(); }} autoFocus toolbar={format} minHeight={format ? 64 : 40} draftKey={`c:${conversationId}`} onArrowUpEmpty={() => editLastOwn("[data-conv-detail] [data-own]")} />
        </div>
        <ComposerActions
          format={format}
          onFormat={() => setFormat(!format)}
          onEmoji={(e) => editor.current?.insertText(e)}
          onGif={setGif}
          onAttach={() => fileInput.current?.click()}
          important={important}
          onImportant={() => setImportant(!important)}
          onSchedule={setScheduleAt}
          scheduled={!!scheduleAt}
          onSend={send}
          canSend={canSend}
          pending={pending}
          onPoll={() => setPolling(true)}
        />
      </div>
      {polling && <PollDialog target={{ conversationId }} onClose={() => setPolling(false)} />}
      <ComposerHint />
      <input
        ref={fileInput}
        type="file"
        multiple
        className="hidden"
        onChange={(e) => {
          setFiles([...files, ...Array.from(e.target.files ?? [])].slice(0, 10));
          e.target.value = "";
        }}
      />
      {files.length > 0 && (
        <ul className="flex flex-wrap gap-2 px-3 pb-2">
          {files.map((f, i) => (
            <li key={i} className="flex items-center gap-2 rounded border border-line bg-paper px-2 py-1 text-xs">
              <span className="max-w-[12rem] truncate font-medium">{f.name}</span>
              <span className="text-muted">{formatBytes(f.size)}</span>
              <button type="button" aria-label={`Retirer ${f.name}`} onClick={() => setFiles(files.filter((_, j) => j !== i))} className="text-muted hover:text-text">
                <IconX width={14} height={14} />
              </button>
            </li>
          ))}
        </ul>
      )}
      {gif && <GifPreview gif={gif} onRemove={() => setGif(null)} />}
      {error && <p className="px-3 pb-2 text-xs text-red-700">{error}</p>}
    </div>
  );
}

export type Person = { id: string; name: string; color: string; title: string | null };

/** Ajout de personnes à une conversation (menu Participants et panneau Détails), avec le choix de l'historique partagé. */
export function AddPeopleForm({ conversationId, isGroup, candidates }: { conversationId: string; isGroup: boolean; candidates: Person[] }) {
  const [selected, setSelected] = useState<Person[]>([]);
  const [addState, addAction, adding] = useActionState(async (prev: Awaited<ReturnType<typeof addConversationMembers>>, fd: FormData) => {
    const res = await addConversationMembers(conversationId, prev, fd);
    if (res?.ok) setSelected([]);
    return res;
  }, undefined);
  return (
    <form action={addAction} className="space-y-2 border-t border-line pt-3">
          <p className="text-xs text-muted">{isGroup ? "Ajouter des personnes" : "Ajouter des personnes crée un nouveau groupe"}</p>
          <PeoplePicker people={candidates} selected={selected} setSelected={setSelected} />
          {isGroup && selected.length > 0 && (
            <label className="block text-xs">
              <span className="mb-1 block text-muted">Historique de la conversation</span>
              <select name="history" defaultValue="all" className="input h-8 py-0 text-xs">
                <option value="all">Inclure tout l’historique</option>
                <option value="30">Inclure les 30 derniers jours</option>
                <option value="7">Inclure les 7 derniers jours</option>
                <option value="1">Inclure le dernier jour</option>
                <option value="none">Ne pas inclure l’historique</option>
              </select>
            </label>
          )}
          {addState?.error && <p className="text-xs text-red-700">{addState.error}</p>}
          <button className="btn btn-primary w-full justify-center" disabled={adding || selected.length === 0}>Ajouter</button>
    </form>
  );
}

function Chip({ p, onRemove }: { p: Person; onRemove: () => void }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-navy-50 py-0.5 pl-0.5 pr-2 text-sm text-navy">
      <Avatar id={p.id} name={p.name} color={p.color} size={24} />
      {p.name}
      <button type="button" onClick={onRemove} aria-label={`Retirer ${p.name}`} className="text-navy/60 hover:text-navy"><IconX width={13} height={13} /></button>
    </span>
  );
}

/** Sélecteur de personnes avec recherche ; envoie des champs cachés userIds. */
export function PeoplePicker({ people, selected, setSelected, autoFocus }: { people: Person[]; selected: Person[]; setSelected: (p: Person[]) => void; autoFocus?: boolean }) {
  const [q, setQ] = useState("");
  const [active, setActive] = useState(0);
  const matches = useMemo(() => {
    const s = q.trim().toLowerCase();
    if (!s) return [];
    return people.filter((p) => !selected.some((x) => x.id === p.id) && p.name.toLowerCase().split(" ").some((w) => w.startsWith(s) || p.name.toLowerCase().startsWith(s))).slice(0, 6);
  }, [q, people, selected]);
  const add = (p: Person) => { setSelected([...selected, p]); setQ(""); setActive(0); };

  return (
    <div className="relative">
      <div className="flex flex-wrap items-center gap-1.5 rounded-md border border-line bg-white px-2 py-1.5 focus-within:border-navy">
        <span className="pl-1 text-sm text-muted">À :</span>
        {selected.map((p) => <Chip key={p.id} p={p} onRemove={() => setSelected(selected.filter((x) => x.id !== p.id))} />)}
        <input
          value={q}
          autoFocus={autoFocus}
          onChange={(e) => { setQ(e.target.value); setActive(0); }}
          onKeyDown={(e) => {
            if (matches.length && e.key === "ArrowDown") { e.preventDefault(); setActive((active + 1) % matches.length); }
            else if (matches.length && e.key === "ArrowUp") { e.preventDefault(); setActive((active - 1 + matches.length) % matches.length); }
            else if (matches.length && e.key === "Enter") { e.preventDefault(); add(matches[active]); }
            else if (e.key === "Backspace" && !q && selected.length) setSelected(selected.slice(0, -1));
          }}
          placeholder={selected.length ? "" : "Saisissez un nom"}
          aria-label="Rechercher une personne"
          className="min-w-[8rem] flex-1 bg-transparent px-1 py-1 text-sm outline-none"
        />
      </div>
      {selected.map((p) => <input key={p.id} type="hidden" name="userIds" value={p.id} />)}
      {matches.length > 0 && (
        <ul role="listbox" className="absolute left-0 right-0 top-full z-30 mt-1 overflow-hidden rounded-md border border-line bg-white py-1 shadow-lg">
          {matches.map((p, i) => (
            <li key={p.id} role="option" aria-selected={i === active}>
              <button type="button" onMouseDown={(e) => { e.preventDefault(); add(p); }} className={`flex w-full items-center gap-3 px-3 py-2 text-left ${i === active ? "bg-navy-50" : "hover:bg-paper"}`}>
                <Avatar id={p.id} name={p.name} color={p.color} size={32} />
                <span className="min-w-0">
                  <span className="block truncate text-sm font-medium">{p.name}</span>
                  {p.title && <span className="block truncate text-xs text-muted">{p.title}</span>}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function NewConversationForm({ people, initial, selfId }: { people: Person[]; initial: Person[]; selfId?: string }) {
  const router = useRouter();
  const [selected, setSelected] = useState<Person[]>(initial);
  const [title, setTitle] = useState("");
  const [empty, setEmpty] = useState(true);
  const [gif, setGif] = useState<Gif | null>(null);
  const [format, setFormat] = useState(false);
  const [important, setImportant] = useState(false);
  const [files, setFiles] = useState<File[]>([]);
  const [scheduleAt, setScheduleAt] = useState<Date | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const editor = useRef<RichEditorHandle>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const drop = useFileDrop((added) => setFiles((cur) => [...cur, ...added].slice(0, 10)));
  const others = selected.filter((p) => p.id !== selfId);
  const canSend = selected.length > 0 && (!empty || !!gif || files.length > 0) && !pending;

  // Même zone de saisie qu'une conversation existante : la conversation est ouverte (ou retrouvée) au premier
  // envoi, puis le message part par le même chemin (texte, pièces jointes, message planifié).
  function send() {
    if (!canSend) return;
    const html = messageHtml(editor.current?.getHTML() ?? "", gif ? [gif.url] : []);
    if (scheduleAt && files.length) return setError("Les pièces jointes ne peuvent pas être planifiées. Retirez-les ou envoyez maintenant.");
    setError(null);
    start(async () => {
      const opened = await openConversation(selected.map((p) => p.id), others.length > 1 ? title : null);
      if (opened.error || !opened.conversationId) return setError(opened.error ?? "Conversation impossible.");
      const conversationId = opened.conversationId;
      if (scheduleAt) {
        const res = await scheduleMessage({ conversationId }, { html, sendAt: scheduleAt.toISOString(), important });
        if (res.error) return setError(res.error);
      } else if (files.length) {
        const fd = new FormData();
        fd.set("conversationId", conversationId);
        fd.set("html", html);
        if (important) fd.set("important", "1");
        files.forEach((f) => fd.append("files", f));
        const res = await fetch("/api/chat-upload", { method: "POST", body: fd });
        if (!res.ok) return setError((await res.json().catch(() => ({}))).error ?? "L’envoi a échoué.");
      } else {
        const res = await sendChatMessage(conversationId, html, important);
        if (res?.error) return setError(res.error);
      }
      editor.current?.clear();
      router.push(`/conversations/${conversationId}`);
    });
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="space-y-2 border-b border-line bg-white px-4 py-3 sm:px-6">
        <PeoplePicker people={people} selected={selected} setSelected={setSelected} autoFocus={initial.length === 0} />
        {others.length > 1 && (
          <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={80} placeholder="Nom du groupe (facultatif)" aria-label="Nom du groupe" className="input" />
        )}
      </div>
      <div className="flex flex-1 flex-col items-center justify-center gap-1 bg-canvas p-6 text-center">
        <p className="font-semibold">{selected.length === 0 ? "Vous démarrez une nouvelle conversation" : others.length === 0 ? "Conversation avec vous-même" : others.length === 1 ? `Nouvelle conversation avec ${others[0].name}` : `Nouveau groupe de ${others.length + 1} personnes`}</p>
        <p className="text-sm text-muted">
          {selected.length === 0 ? "Choisissez une ou plusieurs personnes, puis tapez votre premier message ci-dessous." : others.length === 0 ? "Notes, liens et fichiers que vous seul verrez." : "Tapez votre premier message ci-dessous."}
        </p>
      </div>
      <div className="bg-canvas px-3 pb-3 pt-1 sm:px-6">
        {error && <p role="alert" className="mb-2 text-sm text-red-700">{error}</p>}
        <div {...drop.handlers} className={`group/composer mx-auto max-w-[750px] rounded-md border bg-white focus-within:border-b-2 focus-within:border-b-navy ${drop.dragging ? "border-navy ring-2 ring-navy/30" : important ? "border-red-300" : "border-line"}`}>
          {important && <p className="border-b border-red-100 bg-red-50 px-3 py-1 text-[11px] font-bold uppercase tracking-wide text-red-700">Important !</p>}
          {drop.dragging && <p className="border-b border-line bg-navy-50 px-3 py-1 text-xs text-navy">Déposez les fichiers pour les joindre</p>}
          {scheduleAt && <ScheduleBanner at={scheduleAt} onCancel={() => setScheduleAt(null)} />}
          <div className={format ? "" : "flex items-end"}>
            <div className={format ? "" : "min-w-0 flex-1"}>
              <RichEditor
                id="new-chat-body"
                handleRef={editor}
                placeholder="Taper un message"
                autoFocus={initial.length > 0}
                onSubmit={send}
                onEmptyChange={setEmpty}
                toolbar={format}
                minHeight={format ? 64 : 40}
              />
            </div>
            <ComposerActions
              format={format}
              onFormat={() => setFormat(!format)}
              onEmoji={(e) => editor.current?.insertText(e)}
              onGif={setGif}
              onAttach={() => fileInput.current?.click()}
              important={important}
              onImportant={() => setImportant(!important)}
              onSchedule={setScheduleAt}
              scheduled={!!scheduleAt}
              onSend={send}
              canSend={canSend}
              pending={pending}
            />
          </div>
          <ComposerHint />
          <input
            ref={fileInput}
            type="file"
            multiple
            className="hidden"
            onChange={(e) => {
              setFiles([...files, ...Array.from(e.target.files ?? [])].slice(0, 10));
              e.target.value = "";
            }}
          />
          {gif && (
            <div className="flex items-center gap-2 px-3 pb-2 text-xs text-muted">
              GIF joint
              <button type="button" className="text-navy hover:underline" onClick={() => setGif(null)}>Retirer</button>
            </div>
          )}
          {files.length > 0 && (
            <ul className="flex flex-wrap gap-2 px-3 pb-2">
              {files.map((f, i) => (
                <li key={i} className="flex items-center gap-2 rounded border border-line bg-paper px-2 py-1 text-xs">
                  <span className="max-w-[12rem] truncate font-medium">{f.name}</span>
                  <span className="text-muted">{formatBytes(f.size)}</span>
                  <button type="button" aria-label={`Retirer ${f.name}`} onClick={() => setFiles(files.filter((_, j) => j !== i))} className="text-muted hover:text-text">
                    <IconX width={14} height={14} />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}

/** Panneau "Participants" : liste, ajout, nom du groupe, quitter. */
export function ParticipantsMenu({
  conversationId,
  isGroup,
  title,
  members,
  people,
  hasPhoto = false,
}: {
  conversationId: string;
  isGroup: boolean;
  title: string | null;
  hasPhoto?: boolean;
  members: Person[];
  people: Person[];
}) {
  const [nameState, nameAction, naming] = useActionState(renameConversation.bind(null, conversationId), undefined);
  const [, start] = useTransition();
  const router = useRouter();
  const candidates = people.filter((p) => !members.some((m) => m.id === p.id));
  return (
    <details className="relative">
      <summary className="btn btn-ghost list-none text-navy [&::-webkit-details-marker]:hidden" aria-label="Participants">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><circle cx="9" cy="8" r="3.2" /><path d="M3.5 19c.6-3 2.8-4.8 5.5-4.8s4.9 1.8 5.5 4.8" /><path d="M18 8v6M15 11h6" /></svg>
        <span className="text-sm">{members.length}</span>
      </summary>
      <div className="absolute right-0 top-10 z-40 w-[min(22rem,calc(100vw-2rem))] space-y-3 rounded-lg border border-line bg-white p-3 shadow-xl">
        <p className="text-sm font-semibold">Participants ({members.length})</p>
        <ul className="max-h-48 space-y-1 overflow-y-auto">
          {members.map((m) => (
            <li key={m.id} className="flex items-center gap-2 text-sm">
              <Avatar id={m.id} name={m.name} color={m.color} size={28} card />
              <span className="min-w-0 flex-1 truncate">{m.name}{m.title && <span className="text-muted"> · {m.title}</span>}</span>
            </li>
          ))}
        </ul>
        <AddPeopleForm conversationId={conversationId} isGroup={isGroup} candidates={candidates} />
        {isGroup && (
          <>
            <div className="border-t border-line pt-3">
              <p className="mb-2 text-xs text-muted">Image du groupe</p>
              <PhotoUpload
                kind="c"
                id={conversationId}
                label={hasPhoto ? "Changer l’image" : "Ajouter une image"}
                preview={
                  <span className="inline-flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-full bg-navy text-white">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    {hasPhoto ? <img src={`/api/photo/c/${conversationId}`} alt="" className="h-full w-full object-cover" /> : <span className="text-xs">Groupe</span>}
                  </span>
                }
              />
            </div>
            <form action={nameAction} className="flex gap-2 border-t border-line pt-3">
              <input name="title" defaultValue={title ?? ""} maxLength={80} placeholder="Nom du groupe" aria-label="Nom du groupe" className="input" />
              <button className="btn btn-outline shrink-0" disabled={naming}>Renommer</button>
            </form>
            {nameState?.error && <p className="text-xs text-red-700">{nameState.error}</p>}
            <button
              type="button"
              onClick={() => { if (confirm("Quitter cette conversation ?")) start(async () => { await leaveConversation(conversationId); router.push("/conversations"); }); }}
              className="w-full rounded-md px-3 py-2 text-left text-sm text-red-700 hover:bg-red-50"
            >
              Quitter la conversation
            </button>
          </>
        )}
      </div>
    </details>
  );
}

export function NewChatLink({ className = "", label = "Nouveau message" }: { className?: string; label?: string }) {
  return (
    <Link href="/conversations/new" className={className} aria-label={label} title={label}>
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 4H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-6" /><path d="M17.5 3.5a2.1 2.1 0 0 1 3 3L12 15l-4 1 1-4Z" /></svg>
    </Link>
  );
}
