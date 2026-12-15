"use client";

import { useActionState, useEffect, useMemo, useRef, useState, useTransition } from "react";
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
  startConversation,
} from "@/lib/actions";
import { formatBytes, initials } from "@/lib/utils";
import { IconSend, IconX } from "@/components/icons";
import { GifPreview, type Gif } from "@/components/client/expression-picker";
import { messageHtml, RichEditor, type MentionItem, type RichEditorHandle } from "@/components/client/rich-editor";
import { editLastOwn, MoreMenu, QUOTE_EVENT } from "@/components/client/message-actions";
import { PhotoUpload } from "@/components/client/photo-upload";
import { ComposerActions, useFileDrop } from "@/components/client/composer-bar";
import { useTypingPing } from "@/components/client/lotb";
import { ScheduleBanner } from "@/components/client/schedule";
import { hideConversation, scheduleMessage, setConversationMuted, setConversationPinned } from "@/lib/lotb-actions";
import { Bell, BellOff, EyeOff, Pin, PinOff } from "lucide-react";

/** Sur mobile : liste OU conversation ouverte. Sur ordinateur : les deux côte à côte. */
export function ConversationShell({ panel, children }: { panel: React.ReactNode; children: React.ReactNode }) {
  const segment = useSelectedLayoutSegment();
  const open = segment !== null;
  return (
    <div className="flex min-h-0 flex-1">
      <aside className={`${open ? "hidden md:flex" : "flex"} w-full shrink-0 flex-col border-r border-line bg-panel md:w-[320px]`}>{panel}</aside>
      <section className={`${open ? "flex" : "hidden md:flex"} min-w-0 flex-1 flex-col`}>{children}</section>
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

/** Liste des conversations avec le filtre « Non lus » et « Tout marquer comme lu ». */
export function ConversationListTools({ hasUnread, children }: { hasUnread: boolean; children: React.ReactNode }) {
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [pending, start] = useTransition();
  return (
    <div data-unread-only={unreadOnly || undefined} className="group/list">
      <div className="flex items-center gap-1.5 px-4 pb-2">
        <button type="button" onClick={() => setUnreadOnly(!unreadOnly)} aria-pressed={unreadOnly} className={`rounded-full border px-3 py-1 text-xs transition ${unreadOnly ? "border-navy bg-navy text-white" : "border-line bg-white hover:bg-paper"}`}>
          Non lus
        </button>
        {hasUnread && (
          <button type="button" disabled={pending} onClick={() => start(() => markAllConversationsRead())} className="ml-auto text-xs text-navy hover:underline disabled:opacity-50">
            Tout marquer comme lu
          </button>
        )}
      </div>
      {unreadOnly && !hasUnread && <p className="px-4 py-6 text-sm text-muted">Aucune conversation non lue.</p>}
      <div className="group-data-[unread-only]/list:[&_li:not([data-unread])]:hidden">{children}</div>
    </div>
  );
}

/** Menu « … » d'une conversation dans la liste. */
export function ConversationRowMenu({ conversationId, unread, pinned = false, muted = false }: { conversationId: string; unread: boolean; pinned?: boolean; muted?: boolean }) {
  const [, start] = useTransition();
  return (
    <MoreMenu
      label="Options de la conversation"
      items={[
        unread
          ? { label: "Marquer comme lu", onSelect: () => start(() => markConversationRead(conversationId)) }
          : { label: "Marquer comme non lu", onSelect: () => start(() => markConversationUnread(conversationId)) },
        { label: pinned ? "Désépingler" : "Épingler", icon: pinned ? PinOff : Pin, onSelect: () => start(() => setConversationPinned(conversationId, !pinned)) },
        { label: muted ? "Réactiver les notifications" : "Mettre en sourdine", icon: muted ? Bell : BellOff, onSelect: () => start(() => setConversationMuted(conversationId, !muted)) },
        { label: "Masquer", icon: EyeOff, sep: true, onSelect: () => start(() => hideConversation(conversationId)) },
      ]}
    />
  );
}

export function ChatComposer({ conversationId, mentions, placeholder }: { conversationId: string; mentions: MentionItem[]; placeholder: string }) {
  const router = useRouter();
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
  const canSend = (!empty || !!gif || files.length > 0) && !pending;
  const ping = useTypingPing(conversationId);
  const drop = useFileDrop((added) => setFiles((cur) => [...cur, ...added].slice(0, 10)));
  // « Répondre avec une citation » depuis le menu d'un message.
  useEffect(() => {
    const on = (ev: Event) => editor.current?.insertQuote((ev as CustomEvent<{ html: string }>).detail.html);
    window.addEventListener(QUOTE_EVENT, on);
    return () => window.removeEventListener(QUOTE_EVENT, on);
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
        const res = await scheduleMessage({ conversationId }, { html, sendAt: scheduleAt.toISOString(), important });
        if (res.error) setError(res.error);
        else reset();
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
          reset();
          router.refresh();
        }
      });
      return;
    }
    const before = { gif, important };
    reset();
    start(async () => {
      const res = await sendChatMessage(conversationId, html, before.important);
      if (res?.error) {
        setError(res.error);
        setGif(before.gif);
        setImportant(before.important);
      }
    });
  }

  return (
    <div {...drop.handlers} className={`rounded-md border bg-white focus-within:border-b-2 focus-within:border-b-navy ${drop.dragging ? "border-navy ring-2 ring-navy/30" : important ? "border-red-300" : "border-line"}`}>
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
        />
      </div>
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

function Chip({ p, onRemove }: { p: Person; onRemove: () => void }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-navy-50 py-0.5 pl-0.5 pr-2 text-sm text-navy">
      <span className="inline-flex h-6 w-6 items-center justify-center rounded-full text-[10px] font-semibold text-white" style={{ background: p.color }}>{initials(p.name)}</span>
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
                <span className="inline-flex h-8 w-8 items-center justify-center rounded-full text-xs font-semibold text-white" style={{ background: p.color }}>{initials(p.name)}</span>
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
  const [selected, setSelected] = useState<Person[]>(initial);
  const [state, action, pending] = useActionState(startConversation, undefined);
  const editor = useRef<RichEditorHandle>(null);
  const form = useRef<HTMLFormElement>(null);
  return (
    <form
      ref={form}
      action={(fd) => {
        fd.set("html", editor.current?.getHTML() ?? "");
        return action(fd);
      }}
      className="flex min-h-0 flex-1 flex-col"
    >
      <div className="space-y-2 border-b border-line bg-white px-4 py-3 sm:px-6">
        <PeoplePicker people={people} selected={selected} setSelected={setSelected} autoFocus={initial.length === 0} />
        {selected.filter((p) => p.id !== selfId).length > 1 && (
          <input name="title" maxLength={80} placeholder="Nom du groupe (facultatif)" aria-label="Nom du groupe" className="input" />
        )}
      </div>
      <div className="flex flex-1 items-center justify-center bg-paper p-6 text-center text-sm text-muted">
        {(() => {
          const others = selected.filter((p) => p.id !== selfId);
          if (selected.length === 0) return "Choisissez une ou plusieurs personnes pour démarrer une conversation.";
          if (others.length === 0) return "Conversation avec vous-même : notes, liens et fichiers que vous seul verrez.";
          if (others.length === 1) return `Nouveau message à ${others[0].name}.`;
          return `Nouveau groupe de ${others.length + 1} personnes.`;
        })()}
      </div>
      <div className="border-t border-line bg-paper px-3 py-3 sm:px-6">
        {state?.error && <p className="mb-2 text-sm text-red-700">{state.error}</p>}
        <div className="flex items-end gap-2 rounded-md border border-line bg-white focus-within:border-b-2 focus-within:border-b-navy">
          <div className="min-w-0 flex-1">
            <RichEditor
              id="new-chat-body"
              handleRef={editor}
              placeholder="Taper un message"
              autoFocus={initial.length > 0}
              onSubmit={() => form.current?.requestSubmit()}
            />
          </div>
          <button disabled={pending || selected.length === 0} className="m-1.5 rounded p-1.5 text-navy hover:bg-navy-50 disabled:text-muted/50" aria-label="Envoyer" title="Envoyer">
            <IconSend width={18} height={18} />
          </button>
        </div>
      </div>
    </form>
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
  const [selected, setSelected] = useState<Person[]>([]);
  const [addState, addAction, adding] = useActionState(async (prev: Awaited<ReturnType<typeof addConversationMembers>>, fd: FormData) => {
    const res = await addConversationMembers(conversationId, prev, fd);
    if (res?.ok) setSelected([]);
    return res;
  }, undefined);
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
              <span className="inline-flex h-7 w-7 items-center justify-center rounded-full text-[10px] font-semibold text-white" style={{ background: m.color }}>{initials(m.name)}</span>
              <span className="min-w-0 flex-1 truncate">{m.name}{m.title && <span className="text-muted"> · {m.title}</span>}</span>
            </li>
          ))}
        </ul>
        <form action={addAction} className="space-y-2 border-t border-line pt-3">
          <p className="text-xs text-muted">{isGroup ? "Ajouter des personnes" : "Ajouter des personnes crée un nouveau groupe"}</p>
          <PeoplePicker people={candidates} selected={selected} setSelected={setSelected} />
          {addState?.error && <p className="text-xs text-red-700">{addState.error}</p>}
          <button className="btn btn-primary w-full justify-center" disabled={adding || selected.length === 0}>Ajouter</button>
        </form>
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
