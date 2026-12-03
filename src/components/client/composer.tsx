"use client";

import { useLayoutEffect, useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { postMessage } from "@/lib/actions";
import { formatBytes, initials } from "@/lib/utils";
import { IconPaperclip, IconSend, IconX } from "@/components/icons";
import { EmojiButton, GifButton, GifPreview, insertAtCaret, type Gif } from "@/components/client/expression-picker";

export type Member = { id: string; name: string; color: string };

/** Zone de texte avec suggestions @mention (membres de l'équipe). */
export function MentionTextarea({
  value,
  onChange,
  onSubmit,
  members,
  placeholder,
  rows,
  autoFocus,
  id,
  textareaRef,
}: {
  value: string;
  onChange: (v: string) => void;
  onSubmit: () => void;
  members: Member[];
  placeholder: string;
  rows: number;
  autoFocus?: boolean;
  id: string;
  textareaRef?: React.RefObject<HTMLTextAreaElement | null>;
}) {
  const innerRef = useRef<HTMLTextAreaElement>(null);
  const ref = textareaRef ?? innerRef;
  const pendingCaret = useRef<number | null>(null);
  const [query, setQuery] = useState<string | null>(null);

  // Replace le curseur juste après la mention insérée, dans le même rendu que la nouvelle valeur.
  useLayoutEffect(() => {
    const el = ref.current;
    if (el && pendingCaret.current !== null) {
      el.focus();
      el.setSelectionRange(pendingCaret.current, pendingCaret.current);
      pendingCaret.current = null;
    }
  }, [value]);
  const [active, setActive] = useState(0);

  const matches = useMemo(() => {
    if (query === null) return [];
    const q = query.toLowerCase();
    return members.filter((m) => m.name.toLowerCase().split(" ").some((part) => part.startsWith(q)) || m.name.toLowerCase().startsWith(q)).slice(0, 6);
  }, [query, members]);

  function detect(text: string, caret: number) {
    const before = text.slice(0, caret);
    const m = before.match(/(?:^|\s)@([\p{L}-]{0,20})$/u);
    setQuery(m ? m[1] : null);
    setActive(0);
  }

  function pick(member: Member) {
    const el = ref.current;
    if (!el) return;
    const caret = el.selectionStart;
    const before = value.slice(0, caret).replace(/@([\p{L}-]{0,20})$/u, `@${member.name} `);
    const next = before + value.slice(caret);
    pendingCaret.current = before.length;
    onChange(next);
    setQuery(null);
  }

  return (
    <div className="relative">
      <textarea
        ref={ref}
        id={id}
        value={value}
        autoFocus={autoFocus}
        rows={rows}
        placeholder={placeholder}
        onChange={(e) => {
          onChange(e.target.value);
          detect(e.target.value, e.target.selectionStart);
        }}
        onKeyDown={(e) => {
          if (matches.length > 0) {
            if (e.key === "ArrowDown") { e.preventDefault(); setActive((active + 1) % matches.length); return; }
            if (e.key === "ArrowUp") { e.preventDefault(); setActive((active - 1 + matches.length) % matches.length); return; }
            if (e.key === "Enter" || e.key === "Tab") { e.preventDefault(); pick(matches[active]); return; }
            if (e.key === "Escape") { setQuery(null); return; }
          }
          if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
            e.preventDefault();
            onSubmit();
          }
        }}
        className="block w-full resize-none bg-transparent px-3 py-2.5 text-[14px] leading-relaxed outline-none placeholder:text-muted/80"
      />
      {matches.length > 0 && (
        <ul role="listbox" className="absolute bottom-full left-2 z-30 mb-1 w-64 overflow-hidden rounded-md border border-line bg-white py-1 shadow-lg">
          {matches.map((m, i) => (
            <li key={m.id} role="option" aria-selected={i === active}>
              <button
                type="button"
                onMouseDown={(e) => { e.preventDefault(); pick(m); }}
                className={`flex w-full items-center gap-2 px-3 py-1.5 text-left text-sm ${i === active ? "bg-navy-50" : "hover:bg-paper"}`}
              >
                <span className="inline-flex h-6 w-6 items-center justify-center rounded-full text-[10px] font-semibold text-white" style={{ background: m.color }}>{initials(m.name)}</span>
                {m.name}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function Composer({
  channelId,
  parentId,
  members = [],
  placeholder = "Démarrer une publication. Tapez @ pour mentionner quelqu’un.",
  withSubject = false,
  autoFocus = false,
  onDone,
}: {
  channelId: string;
  parentId?: string;
  members?: Member[];
  placeholder?: string;
  withSubject?: boolean;
  autoFocus?: boolean;
  onDone?: () => void;
}) {
  const router = useRouter();
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const fileInput = useRef<HTMLInputElement>(null);
  const textarea = useRef<HTMLTextAreaElement>(null);
  const [gif, setGif] = useState<Gif | null>(null);

  const canSend = (body.trim().length > 0 || files.length > 0 || subject.trim().length > 0 || !!gif) && !pending;

  function send() {
    if (!canSend) return;
    setError(null);
    // Le GIF est envoyé comme un lien GIPHY sur sa propre ligne, affiché en image dans le message.
    const text = [body.trim(), gif?.url].filter(Boolean).join("\n");
    startTransition(async () => {
      try {
        if (files.length > 0) {
          const fd = new FormData();
          fd.set("channelId", channelId);
          fd.set("asMessage", "1");
          fd.set("body", text);
          fd.set("subject", subject);
          if (parentId) fd.set("parentId", parentId);
          files.forEach((f) => fd.append("files", f));
          const res = await fetch("/api/upload", { method: "POST", body: fd });
          if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error ?? "L’envoi a échoué.");
          router.refresh();
        } else {
          const fd = new FormData();
          fd.set("body", text);
          fd.set("subject", subject);
          if (parentId) fd.set("parentId", parentId);
          const res = await postMessage(channelId, undefined, fd);
          if (res?.error) throw new Error(res.error);
        }
        setBody("");
        setSubject("");
        setFiles([]);
        setGif(null);
        onDone?.();
      } catch (e) {
        setError(e instanceof Error ? e.message : "Envoi impossible.");
      }
    });
  }

  const id = `composer-${parentId ?? channelId}`;
  return (
    <div className="rounded-md border border-line bg-white focus-within:border-b-2 focus-within:border-b-navy">
      {withSubject && (
        <>
          <label className="sr-only" htmlFor={`${id}-subject`}>Objet</label>
          <input
            id={`${id}-subject`}
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
            placeholder="Ajouter un objet"
            maxLength={200}
            className="block w-full border-b border-line bg-transparent px-3 py-2.5 font-display text-[16px] font-semibold outline-none placeholder:font-normal placeholder:text-muted/80"
          />
        </>
      )}
      <label className="sr-only" htmlFor={id}>{placeholder}</label>
      <MentionTextarea id={id} textareaRef={textarea} value={body} onChange={setBody} onSubmit={send} members={members} placeholder={placeholder} rows={withSubject ? 3 : 1} autoFocus={autoFocus} />
      {gif && <GifPreview gif={gif} onRemove={() => setGif(null)} />}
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
      <div className="flex items-center justify-between gap-2 px-1.5 pb-1.5">
        <div className="flex min-w-0 items-center gap-1">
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
          <button type="button" onClick={() => fileInput.current?.click()} className="rounded p-1.5 text-muted hover:bg-black/5 hover:text-text" aria-label="Joindre des fichiers" title="Joindre des fichiers">
            <IconPaperclip width={18} height={18} />
          </button>
          <EmojiButton onPick={(e) => insertAtCaret(textarea.current, body, e, setBody)} />
          <GifButton onPick={setGif} />
          {error ? <span className="truncate text-xs text-red-700">{error}</span> : <span className="hidden truncate text-xs text-muted lg:inline">Entrée pour envoyer · Maj+Entrée pour aller à la ligne</span>}
        </div>
        <button type="button" onClick={send} disabled={!canSend} className="rounded p-1.5 text-navy hover:bg-navy-50 disabled:text-muted/50 disabled:hover:bg-transparent" aria-label="Envoyer" title="Envoyer">
          {pending ? <span className="block h-[18px] w-[18px] animate-spin rounded-full border-2 border-navy border-t-transparent" /> : <IconSend width={18} height={18} />}
        </button>
      </div>
    </div>
  );
}

/** Carte "Publier dans le canal" en haut de l'onglet Publications. */
export function NewPostCard({ channelId, channelName, members, me }: { channelId: string; channelName: string; members: Member[]; me: { name: string; color: string } }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="rounded-lg bg-white p-3 shadow-[0_1px_3px_rgba(0,0,0,0.1)]">
      {!open ? (
        <button type="button" onClick={() => setOpen(true)} className="flex w-full items-center gap-3 rounded-md px-1 py-1 text-left">
          <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-semibold text-white" style={{ background: me.color }}>{initials(me.name)}</span>
          <span className="flex-1 rounded-md border border-line px-3 py-2 text-sm text-muted hover:border-navy/40">Publier dans le canal {channelName}</span>
        </button>
      ) : (
        <div>
          <div className="mb-2 flex items-center justify-between">
            <p className="text-sm font-semibold">Nouvelle publication</p>
            <button type="button" onClick={() => setOpen(false)} className="rounded p-1 text-muted hover:bg-black/5" aria-label="Fermer"><IconX width={16} height={16} /></button>
          </div>
          <Composer channelId={channelId} members={members} withSubject autoFocus placeholder="Rédigez votre message. Tapez @ pour mentionner quelqu’un." onDone={() => setOpen(false)} />
        </div>
      )}
    </div>
  );
}

export function ReplyBox({ channelId, parentId, members }: { channelId: string; parentId: string; members: Member[] }) {
  const [open, setOpen] = useState(false);
  if (!open)
    return (
      <button type="button" onClick={() => setOpen(true)} className="flex items-center gap-2 px-4 py-2.5 text-[13px] font-semibold text-navy hover:underline">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M9 14 4 9l5-5" /><path d="M4 9h10a6 6 0 0 1 6 6v5" /></svg>
        Répondre
      </button>
    );
  return (
    <div className="px-3 py-2.5">
      <Composer channelId={channelId} parentId={parentId} members={members} placeholder="Répondre dans le thread" autoFocus />
    </div>
  );
}
