"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { postMessage } from "@/lib/actions";
import { formatBytes, initials } from "@/lib/utils";
import { IconPaperclip, IconSend, IconX } from "@/components/icons";
import { EmojiButton, GifButton, GifPreview, type Gif } from "@/components/client/expression-picker";
import { FormatToggle, ImportantToggle, messageHtml, RichEditor, type MentionItem, type RichEditorHandle } from "@/components/client/rich-editor";

export type Member = { id: string; name: string; color: string };

export function Composer({
  channelId,
  parentId,
  mentions = [],
  placeholder = "Démarrer une publication. Tapez @ pour mentionner quelqu’un.",
  withSubject = false,
  autoFocus = false,
  onDone,
}: {
  channelId: string;
  parentId?: string;
  mentions?: MentionItem[];
  placeholder?: string;
  withSubject?: boolean;
  autoFocus?: boolean;
  onDone?: () => void;
}) {
  const router = useRouter();
  const [subject, setSubject] = useState("");
  const [empty, setEmpty] = useState(true);
  const [format, setFormat] = useState(false);
  const [important, setImportant] = useState(false);
  const [files, setFiles] = useState<File[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const fileInput = useRef<HTMLInputElement>(null);
  const editor = useRef<RichEditorHandle>(null);
  const [gif, setGif] = useState<Gif | null>(null);

  const canSend = (!empty || files.length > 0 || subject.trim().length > 0 || !!gif) && !pending;

  function send() {
    if (!canSend) return;
    setError(null);
    const html = messageHtml(editor.current?.getHTML() ?? "", gif ? [gif.url] : []);
    startTransition(async () => {
      try {
        if (files.length > 0) {
          const fd = new FormData();
          fd.set("channelId", channelId);
          fd.set("asMessage", "1");
          fd.set("html", html);
          fd.set("subject", subject);
          if (important) fd.set("important", "1");
          if (parentId) fd.set("parentId", parentId);
          files.forEach((f) => fd.append("files", f));
          const res = await fetch("/api/upload", { method: "POST", body: fd });
          if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error ?? "L’envoi a échoué.");
          router.refresh();
        } else {
          const fd = new FormData();
          fd.set("html", html);
          fd.set("subject", subject);
          if (important) fd.set("important", "1");
          if (parentId) fd.set("parentId", parentId);
          const res = await postMessage(channelId, undefined, fd);
          if (res?.error) throw new Error(res.error);
        }
        editor.current?.clear();
        setEmpty(true);
        setImportant(false);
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
    <div className={`rounded-md border bg-white focus-within:border-b-2 focus-within:border-b-navy ${important ? "border-red-300" : "border-line"}`}>
      {important && <p className="border-b border-red-100 bg-red-50 px-3 py-1 text-[11px] font-bold uppercase tracking-wide text-red-700">Important !</p>}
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
      <RichEditor id={id} handleRef={editor} items={mentions} placeholder={placeholder} onSubmit={send} onEmptyChange={setEmpty} autoFocus={autoFocus} toolbar={format} minHeight={withSubject ? 72 : 40} />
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
          <EmojiButton onPick={(e) => editor.current?.insertText(e)} />
          <GifButton onPick={setGif} />
          <FormatToggle on={format} onToggle={() => setFormat(!format)} />
          {!parentId && <ImportantToggle on={important} onToggle={() => setImportant(!important)} />}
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
export function NewPostCard({ channelId, channelName, mentions, me }: { channelId: string; channelName: string; mentions: MentionItem[]; me: { name: string; color: string } }) {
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
          <Composer channelId={channelId} mentions={mentions} withSubject autoFocus placeholder="Rédigez votre message. Tapez @ pour mentionner quelqu’un." onDone={() => setOpen(false)} />
        </div>
      )}
    </div>
  );
}

export function ReplyBox({ channelId, parentId, mentions }: { channelId: string; parentId: string; mentions: MentionItem[] }) {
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
      <Composer channelId={channelId} parentId={parentId} mentions={mentions} placeholder="Répondre dans le thread" autoFocus />
    </div>
  );
}
