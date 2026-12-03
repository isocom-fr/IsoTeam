"use client";

import { useActionState, useEffect, useMemo, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter, useSelectedLayoutSegment } from "next/navigation";
import {
  addConversationMembers,
  deleteChatMessage,
  editChatMessage,
  leaveConversation,
  markConversationRead,
  renameConversation,
  sendChatMessage,
  startConversation,
} from "@/lib/actions";
import { initials } from "@/lib/utils";
import { IconEdit, IconSend, IconTrash, IconX } from "@/components/icons";
import { MentionTextarea, type Member } from "@/components/client/composer";
import { EmojiButton, GifButton, GifPreview, insertAtCaret, type Gif } from "@/components/client/expression-picker";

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

/** Marque la conversation comme lue à l'affichage et à chaque nouveau message. */
export function MarkRead({ conversationId, lastId }: { conversationId: string; lastId: string | null }) {
  useEffect(() => {
    if (lastId) markConversationRead(conversationId).catch(() => {});
  }, [conversationId, lastId]);
  return null;
}

export function ChatComposer({ conversationId, members, placeholder }: { conversationId: string; members: Member[]; placeholder: string }) {
  const [body, setBody] = useState("");
  const [gif, setGif] = useState<Gif | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const textarea = useRef<HTMLTextAreaElement>(null);
  const canSend = (body.trim().length > 0 || !!gif) && !pending;

  function send() {
    if (!canSend) return;
    const before = { body, gif };
    const text = [body.trim(), gif?.url].filter(Boolean).join("\n");
    setError(null);
    setBody("");
    setGif(null);
    start(async () => {
      const res = await sendChatMessage(conversationId, text);
      if (res?.error) {
        setError(res.error);
        setBody(before.body);
        setGif(before.gif);
      }
    });
  }

  return (
    <div className="rounded-md border border-line bg-white focus-within:border-b-2 focus-within:border-b-navy">
      <label className="sr-only" htmlFor={`chat-${conversationId}`}>{placeholder}</label>
      <MentionTextarea id={`chat-${conversationId}`} textareaRef={textarea} value={body} onChange={setBody} onSubmit={send} members={members} placeholder={placeholder} rows={1} autoFocus />
      {gif && <GifPreview gif={gif} onRemove={() => setGif(null)} />}
      <div className="flex items-center justify-between gap-2 px-1.5 pb-1.5">
        <EmojiButton onPick={(e) => insertAtCaret(textarea.current, body, e, setBody)} />
        <GifButton onPick={setGif} />
        {error ? <span className="truncate px-1.5 text-xs text-red-700">{error}</span> : <span className="hidden truncate px-1.5 text-xs text-muted lg:inline">Entrée pour envoyer · Maj+Entrée pour aller à la ligne</span>}
        <button type="button" onClick={send} disabled={!canSend} className="ml-auto rounded p-1.5 text-navy hover:bg-navy-50 disabled:text-muted/50 disabled:hover:bg-transparent" aria-label="Envoyer" title="Envoyer">
          <IconSend width={18} height={18} />
        </button>
      </div>
    </div>
  );
}

/** Bulle de message avec modifier / supprimer pour son auteur. */
export function ChatBubble({ id, body, mine, children }: { id: string; body: string; mine: boolean; children: React.ReactNode }) {
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(body);
  const [pending, start] = useTransition();
  if (editing)
    return (
      <div className="w-full max-w-[560px] space-y-2 rounded-lg bg-white p-2 shadow-sm">
        <textarea className="input min-h-16" value={value} onChange={(e) => setValue(e.target.value)} autoFocus aria-label="Message" />
        <div className="flex justify-end gap-2">
          <button className="btn btn-ghost" onClick={() => setEditing(false)}>Annuler</button>
          <button className="btn btn-primary" disabled={pending || !value.trim()} onClick={() => start(async () => { await editChatMessage(id, value); setEditing(false); })}>
            Enregistrer
          </button>
        </div>
      </div>
    );
  return (
    <div className={`group/bubble relative flex items-start gap-1 ${mine ? "flex-row-reverse" : ""}`}>
      {children}
      {mine && (
        <div className="flex shrink-0 items-center opacity-100 transition sm:opacity-0 sm:group-hover/bubble:opacity-100 sm:focus-within:opacity-100">
          <button type="button" onClick={() => { setValue(body); setEditing(true); }} className="rounded p-1 text-muted hover:bg-black/5 hover:text-text" aria-label="Modifier le message" title="Modifier">
            <IconEdit width={14} height={14} />
          </button>
          <button
            type="button"
            disabled={pending}
            onClick={() => { if (confirm("Supprimer ce message ?")) start(() => deleteChatMessage(id)); }}
            className="rounded p-1 text-muted hover:bg-red-50 hover:text-red-700"
            aria-label="Supprimer le message"
            title="Supprimer"
          >
            <IconTrash width={14} height={14} />
          </button>
        </div>
      )}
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

export function NewConversationForm({ people, initial }: { people: Person[]; initial: Person[] }) {
  const [selected, setSelected] = useState<Person[]>(initial);
  const [state, action, pending] = useActionState(startConversation, undefined);
  const [body, setBody] = useState("");
  return (
    <form action={action} className="flex min-h-0 flex-1 flex-col">
      <div className="space-y-2 border-b border-line bg-white px-4 py-3 sm:px-6">
        <PeoplePicker people={people} selected={selected} setSelected={setSelected} autoFocus={initial.length === 0} />
        {selected.length > 1 && (
          <input name="title" maxLength={80} placeholder="Nom du groupe (facultatif)" aria-label="Nom du groupe" className="input" />
        )}
      </div>
      <div className="flex flex-1 items-center justify-center bg-paper p-6 text-center text-sm text-muted">
        {selected.length === 0 ? "Choisissez une ou plusieurs personnes pour démarrer une conversation." : selected.length === 1 ? `Nouvelle conversation avec ${selected[0].name}.` : `Nouveau groupe de ${selected.length + 1} personnes.`}
      </div>
      <div className="border-t border-line bg-paper px-3 py-3 sm:px-6">
        {state?.error && <p className="mb-2 text-sm text-red-700">{state.error}</p>}
        <div className="flex items-end gap-2 rounded-md border border-line bg-white focus-within:border-b-2 focus-within:border-b-navy">
          <textarea
            name="body"
            value={body}
            onChange={(e) => setBody(e.target.value)}
            rows={1}
            autoFocus={initial.length > 0}
            placeholder="Tapez un message"
            aria-label="Premier message"
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                e.currentTarget.form?.requestSubmit();
              }
            }}
            className="block flex-1 resize-none bg-transparent px-3 py-2.5 text-[14px] outline-none placeholder:text-muted/80"
          />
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
}: {
  conversationId: string;
  isGroup: boolean;
  title: string | null;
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

export function NewChatLink({ className = "", label = "Nouvelle conversation" }: { className?: string; label?: string }) {
  return (
    <Link href="/conversations/new" className={className} aria-label={label} title={label}>
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 4H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-6" /><path d="M17.5 3.5a2.1 2.1 0 0 1 3 3L12 15l-4 1 1-4Z" /></svg>
    </Link>
  );
}
