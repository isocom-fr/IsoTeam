"use client";

import { SUBJECT_REQUIRED } from "@/lib/announce";
import { AnnouncementEditor, AnnouncementToggle, CrossPostPicker, CrossPostSummary, EMPTY_ANNOUNCEMENT, type Announcement } from "@/components/client/post-options";

import { FOCUS_COMPOSER_EVENT, QUOTE_EVENT, REPLY_EVENT } from "@/components/client/message-shortcuts";

import { Avatar } from "@/components/ui";

import { useEffect, useRef, useState } from "react";
import { useTransition } from "@/components/client/use-safe-transition";
import { useRouter } from "next/navigation";
import { postMessage } from "@/lib/actions";
import { formatBytes } from "@/lib/utils";
import { IconX } from "@/components/icons";
import { GifPreview, type Gif } from "@/components/client/expression-picker";
import { ComposerActions, ComposerHint, useFileDrop } from "@/components/client/composer-bar";
import { PollDialog } from "@/components/client/poll";
import { editLastOwn } from "@/components/client/message-actions";
import { ScheduleBanner, useScheduledEdit } from "@/components/client/schedule";
import { cancelScheduled, scheduleMessage } from "@/lib/lotb-actions";
import { clearDraft, loadDraft, saveDraft } from "@/lib/drafts";
import { batchTooHeavy } from "@/lib/upload-size";
import { useSendKey } from "@/components/client/send-key";
import { showToast } from "@/components/client/toast";
import dynamic from "next/dynamic";
import { messageHtml, type MentionItem, type RichEditorHandle } from "@/components/client/rich-editor-bits";
import { errorText } from "@/lib/user-error";
import { errorOf } from "@/lib/read-json";

// Éditeur TipTap chargé seulement quand une zone de saisie s'ouvre (audit du 23/12/2026) : la carte
// « Nouvelle publication » et « Répondre » sont fermées à l'ouverture d'un canal.
const RichEditor = dynamic(() => import("@/components/client/rich-editor").then((m) => m.RichEditor), {
  ssr: false,
  loading: () => <div className="min-h-[72px] px-3 py-2.5 text-[14px] text-muted/80" aria-busy="true">Chargement…</div>,
});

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
  const [ack, setAck] = useState(false);
  const [polling, setPolling] = useState(false);
  const [files, setFiles] = useState<File[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [sending, startTransition] = useTransition();
  const [uploading, setUploading] = useState(false);
  const pending = sending || uploading;
  const sendKey = useSendKey();
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  const fileInput = useRef<HTMLInputElement>(null);
  const editor = useRef<RichEditorHandle>(null);
  const subjectInput = useRef<HTMLInputElement>(null);
  // Citation (Alt+R) arrivée avant le chargement de l'éditeur (chargé à la demande) : insérée dès qu'il est prêt.
  const pendingQuote = useRef<string | null>(null);
  const [gif, setGif] = useState<Gif | null>(null);
  const [scheduleAt, setScheduleAt] = useState<Date | null>(null);

  // Nouvelle publication : annonce (bandeau, titre) et copies dans d'autres canaux.
  const [kind, setKind] = useState<"post" | "announcement">("post");
  const [ann, setAnn] = useState<Announcement>(EMPTY_ANNOUNCEMENT);
  const [alsoIn, setAlsoIn] = useState<string[]>([]);
  const [crossOpen, setCrossOpen] = useState(false);
  const isAnn = withSubject && kind === "announcement";
  const canSend = (!empty || files.length > 0 || subject.trim().length > 0 || !!gif || (isAnn && ann.headline.trim().length > 0)) && !pending;
  // Brouillon : nouvelle publication du canal ou réponse dans ce fil (l'objet est gardé avec le texte).
  const draftKey = parentId ? `r:${parentId}` : `ch:${channelId}`;
  useEffect(() => {
    if (!withSubject) return;
    const d = loadDraft(draftKey);
    // Lecture du stockage du navigateur après l'affichage (absent côté serveur).
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (d?.subject) setSubject(d.subject);
  }, [draftKey, withSubject]);
  const drop = useFileDrop((added) => setFiles((cur) => [...cur, ...added].slice(0, 10)));
  // Citation dans la réponse de ce fil (Alt+R sur un message du canal).
  useEffect(() => {
    if (!parentId) return;
    const on = (ev: Event) => {
      const d = (ev as CustomEvent<{ html: string; threadId?: string }>).detail;
      if (d.threadId !== parentId) return;
      if (editor.current) editor.current.insertQuote(d.html);
      else pendingQuote.current = d.html;
    };
    // « Répondre » depuis une notification : la réponse du fil prend le curseur.
    const focus = () => editor.current?.focus();
    window.addEventListener(QUOTE_EVENT, on);
    window.addEventListener(FOCUS_COMPOSER_EVENT, focus);
    return () => {
      window.removeEventListener(QUOTE_EVENT, on);
      window.removeEventListener(FOCUS_COMPOSER_EVENT, focus);
    };
  }, [parentId]);
  const changeSubject = (v: string) => {
    setSubject(v);
    saveDraft(draftKey, { subject: v });
  };
  // « Modifier » une publication planifiée (nouvelle publication du canal seulement).
  const sched = useScheduledEdit(parentId ? {} : { channelId }, (d) => {
    editor.current?.setContent(d.html);
    setEmpty(false);
    setImportant(d.important);
    if (withSubject) changeSubject(d.subject ?? "");
    setScheduleAt(new Date(d.sendAt) > new Date(Date.now() + 60_000) ? new Date(d.sendAt) : null);
  });

  function send() {
    if (!canSend) return;
    setError(null);
    const html = messageHtml(editor.current?.getHTML() ?? "", gif ? [gif.url] : []);
    if (isAnn && !ann.headline.trim()) return setError("Donnez un titre à l’annonce.");
    // Objet obligatoire pour une nouvelle publication (contrôlé aussi côté serveur).
    if (withSubject && !isAnn && !subject.trim()) {
      subjectInput.current?.focus();
      return setError(SUBJECT_REQUIRED);
    }
    if (scheduleAt) {
      if (files.length) return setError("Les pièces jointes ne peuvent pas être planifiées. Retirez-les ou publiez maintenant.");
      if (isAnn || alsoIn.length) return setError("Les annonces et les publications dans plusieurs canaux ne peuvent pas être planifiées.");
      if (ack) return setError("Une publication à confirmer ne peut pas être planifiée. Retirez la demande de confirmation ou publiez maintenant.");
      startTransition(async () => {
        const res = await scheduleMessage({ channelId }, { html, sendAt: scheduleAt.toISOString(), important, subject, replaceId: sched.editingId });
        if (res.error) return setError(res.error);
        sched.done();
        editor.current?.clear();
        setEmpty(true);
        setImportant(false);
        changeSubject("");
        setGif(null);
        setScheduleAt(null);
        onDone?.();
      });
      return;
    }
    const heavy = files.length ? batchTooHeavy([...files, ...(isAnn && ann.image ? [ann.image] : [])]) : null;
    if (heavy) return setError(heavy);
    const clientKey = sendKey.keyFor([html, subject, parentId ?? "", isAnn ? ann.headline : "", ...files.map((f) => `${f.name}:${f.size}`)].join("|"));
    const typed = editor.current?.getHTML() ?? "";
    // Avec des fichiers, hors transition : l'application ne se fige pas pendant un long envoi (audit du 28/12/2026).
    const launch = files.length ? (fn: () => Promise<void>) => { setUploading(true); void fn().finally(() => { if (alive.current) setUploading(false); }); } : startTransition;
    launch(async () => {
      // Image de bandeau déjà envoyée : retirée si la publication échoue ensuite (audit du 23/12/2026).
      let bannerId: string | null = null;
      try {
        // Champs d'annonce et copies, ajoutés aux deux voies d'envoi (avec ou sans fichiers).
        const extras = async (fd: FormData) => {
          if (!withSubject) return;
          if (alsoIn.length) fd.set("alsoIn", alsoIn.join(","));
          if (!isAnn) return;
          fd.set("kind", "announcement");
          fd.set("headline", ann.headline);
          fd.set("subheadline", ann.subheadline);
          fd.set("bannerColor", ann.color);
          if (ann.image) {
            const up = new FormData();
            up.set("channelId", channelId);
            up.set("file", ann.image);
            const r = await fetch("/api/banner", { method: "POST", body: up });
            const j = (await r.json().catch(() => ({}))) as { id?: string; error?: string };
            if (!r.ok || !j.id) throw new Error(j.error ?? "L’image du bandeau n’a pas pu être envoyée.");
            bannerId = j.id;
            fd.set("bannerFileId", j.id);
          }
        };
        if (files.length > 0) {
          const fd = new FormData();
          fd.set("clientKey", clientKey);
          fd.set("channelId", channelId);
          fd.set("asMessage", "1");
          fd.set("html", html);
          fd.set("subject", subject);
          if (important) fd.set("important", "1");
          if (ack && !parentId) fd.set("ack", "1");
          if (parentId) fd.set("parentId", parentId);
          files.forEach((f) => fd.append("files", f));
          await extras(fd);
          const res = await fetch("/api/upload", { method: "POST", body: fd });
          if (!res.ok) throw new Error(await errorOf(res, "L’envoi a échoué."));
          router.refresh();
        } else {
          const fd = new FormData();
          fd.set("clientKey", clientKey);
          fd.set("html", html);
          fd.set("subject", subject);
          if (important) fd.set("important", "1");
          if (ack && !parentId) fd.set("ack", "1");
          if (parentId) fd.set("parentId", parentId);
          await extras(fd);
          const res = await postMessage(channelId, undefined, fd);
          if (res?.error) throw new Error(res.error);
        }
        sendKey.done();
        // Publication planifiée modifiée puis publiée tout de suite : l'ancienne planification est annulée.
        if (sched.editingId) {
          void cancelScheduled(sched.editingId).catch(() => {});
          sched.done();
        }
        if (!alive.current) return clearDraft(draftKey);
        editor.current?.clear();
        setEmpty(true);
        setImportant(false);
        setAck(false);
        changeSubject("");
        setFiles([]);
        setGif(null);
        setKind("post");
        setAnn(EMPTY_ANNOUNCEMENT);
        setAlsoIn([]);
        setCrossOpen(false);
        onDone?.();
      } catch (e) {
        if (bannerId) void fetch(`/api/banner?id=${encodeURIComponent(bannerId)}`, { method: "DELETE" }).catch(() => {});
        const message = errorText(e, "Envoi impossible. Vérifiez la connexion et réessayez.");
        // Page quittée pendant l'envoi : texte gardé en brouillon, échec signalé.
        if (!alive.current) {
          if (typed || subject) saveDraft(draftKey, { html: typed, ...(withSubject ? { subject } : {}) });
          showToast(`Publication non envoyée, gardée en brouillon. ${message}`);
        } else setError(message);
      }
    });
  }

  const id = `composer-${parentId ?? channelId}`;
  // Nouvelle publication (lot F) : la carte elle-même sert de cadre, comme dans Teams ; pas de bordure intérieure.
  const post = withSubject;
  const frame = post
    ? `group/composer bg-white ${drop.dragging ? "ring-2 ring-inset ring-navy/30" : ""}`
    : `group/composer rounded-md border bg-white focus-within:border-b-2 focus-within:border-b-navy ${drop.dragging ? "border-navy ring-2 ring-navy/30" : important ? "border-red-300" : "border-line"}`;
  const editorEl = (
    <RichEditor
      id={id}
      handleRef={editor}
      items={mentions}
      placeholder={placeholder}
      onSubmit={send}
      onEmptyChange={setEmpty}
      autoFocus={autoFocus}
      toolbar={post || format}
      toolbarExtra={post ? <AnnouncementToggle on={isAnn} onToggle={() => setKind(isAnn ? "post" : "announcement")} /> : undefined}
      minHeight={post ? 100 : format ? 72 : 40}
      draftKey={draftKey}
      onReady={() => {
        if (pendingQuote.current && editor.current) editor.current.insertQuote(pendingQuote.current);
        pendingQuote.current = null;
      }}
      onArrowUpEmpty={parentId ? () => editLastOwn(`[data-thread-id="${parentId}"][data-own]`) : undefined}
    />
  );
  const actionsEl = (
    <ComposerActions
      variant={post ? "post" : "chat"}
      onCross={post ? () => setCrossOpen(!crossOpen) : undefined}
      crossCount={alsoIn.length}
      format={format}
      onFormat={() => setFormat(!format)}
      onEmoji={(e) => editor.current?.insertText(e)}
      onGif={setGif}
      onAttach={() => fileInput.current?.click()}
      important={important}
      onImportant={() => setImportant(!important)}
      onSchedule={parentId ? undefined : setScheduleAt}
      scheduled={!!scheduleAt}
      ack={ack}
      onAck={parentId ? undefined : () => setAck(!ack)}
      onPoll={parentId ? undefined : () => setPolling(true)}
      onSend={send}
      canSend={canSend}
      pending={pending}
    />
  );
  // Pièces jointes en attente et erreur : au-dessus du pied de carte pour une publication, sous la saisie sinon.
  const attachEl = (
    <>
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
      {error && <p className="px-3 pb-2 text-xs text-red-700">{error}</p>}
    </>
  );
  return (
    <div {...drop.handlers} className={frame}>
      {drop.dragging && <p className="border-b border-line bg-navy-50 px-3 py-1 text-xs text-navy">Déposez les fichiers pour les joindre</p>}
      {important && <p className="border-b border-red-100 bg-red-50 px-3 py-1 text-[11px] font-bold uppercase tracking-wide text-red-700">Important !</p>}
      {ack && <p className="flex items-center justify-between gap-2 border-b border-line bg-navy-50 px-3 py-1 text-[12px] text-navy">À lire et confirmer : chaque destinataire devra cliquer « J’ai lu ». <button type="button" className="font-semibold hover:underline" onClick={() => setAck(false)}>Retirer</button></p>}
      {scheduleAt && <ScheduleBanner at={scheduleAt} onCancel={() => setScheduleAt(null)} />}
      {withSubject && crossOpen && <CrossPostPicker channelId={channelId} selected={alsoIn} onChange={setAlsoIn} onClose={() => setCrossOpen(false)} />}
      {isAnn && <AnnouncementEditor value={ann} onChange={setAnn} />}
      {withSubject && !isAnn && (
        <>
          <label className="sr-only" htmlFor={`${id}-subject`}>Objet</label>
          <input
            id={`${id}-subject`}
            ref={subjectInput}
            required
            aria-invalid={error === SUBJECT_REQUIRED || undefined}
            value={subject}
            onChange={(e) => {
              changeSubject(e.target.value);
              if (error === SUBJECT_REQUIRED) setError(null);
            }}
            placeholder="Ajouter un objet"
            maxLength={200}
            className="block w-full border-b border-line bg-transparent px-4 py-3 text-[18px] outline-none placeholder:text-muted aria-invalid:border-b-red-400 aria-invalid:placeholder:text-red-700/70"
          />
        </>
      )}
      {withSubject && !crossOpen && alsoIn.length > 0 && <CrossPostSummary channelId={channelId} selected={alsoIn} onChange={setAlsoIn} onEdit={() => setCrossOpen(true)} />}
      {post ? (
        <>
          <div className="px-1 pt-1">{editorEl}</div>
          {attachEl}
          {actionsEl}
        </>
      ) : (
        <>
          <div className={format ? "" : "flex items-end"}>
            <div className={format ? "" : "min-w-0 flex-1"}>{editorEl}</div>
            {actionsEl}
          </div>
          <ComposerHint />
          {attachEl}
        </>
      )}
      {polling && <PollDialog target={{ channelId }} onClose={() => setPolling(false)} />}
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
    </div>
  );
}

/** Carte "Publier dans le canal" en haut de l'onglet Publications. */
export function NewPostCard({ channelId, channelName, mentions, me }: { channelId: string; channelName: string; mentions: MentionItem[]; me: { id?: string; name: string; color: string } }) {
  const [open, setOpen] = useState(false);
  return (
    <div className={`rounded-md bg-white shadow-[0_1px_4px_rgba(0,0,0,0.14)] ${open ? "" : "p-3"}`}>
      {!open ? (
        <button type="button" onClick={() => setOpen(true)} className="flex w-full items-center gap-3 rounded-md px-1 py-1 text-left">
          <Avatar id={me.id} name={me.name} color={me.color} size={32} />
          <span className="flex-1 rounded-md border border-line px-3 py-2 text-sm text-muted hover:border-navy/40">Publier dans le canal {channelName}</span>
        </button>
      ) : (
        <div role="group" aria-label="Nouvelle publication">
          {/* En-tête comme dans Teams (lot F) : mon avatar et mon nom, croix à droite ; le brouillon est gardé à la fermeture. */}
          <div className="mx-4 flex items-center gap-2.5 border-b border-line py-3">
            <Avatar id={me.id} name={me.name} color={me.color} size={32} />
            <p className="min-w-0 flex-1 truncate text-[14px] font-semibold">{me.name}</p>
            <button type="button" onClick={() => setOpen(false)} className="rounded p-1 text-muted hover:bg-black/5 hover:text-text" aria-label="Fermer" title="Fermer"><IconX width={20} height={20} /></button>
          </div>
          <Composer channelId={channelId} mentions={mentions} withSubject autoFocus placeholder="Taper un message" onDone={() => setOpen(false)} />
        </div>
      )}
    </div>
  );
}

export function ReplyBox({ channelId, parentId, mentions, me }: { channelId: string; parentId: string; mentions: MentionItem[]; /** Mon avatar devant la zone « Répondre » (lot D4) */ me?: { id: string; name: string; color: string } }) {
  const [open, setOpen] = useState(false);
  // Alt+Maj+R (répondre au dernier message reçu) ou Alt+R (citer) : ouvre la zone de réponse de ce fil.
  useEffect(() => {
    const on = (ev: Event) => {
      if ((ev as CustomEvent<{ threadId: string }>).detail.threadId === parentId) setOpen(true);
    };
    window.addEventListener(REPLY_EVENT, on);
    return () => window.removeEventListener(REPLY_EVENT, on);
  }, [parentId]);
  if (!open)
    return (
      <div className="flex items-center gap-3 px-4 py-2.5">
        {me && <Avatar id={me.id} name={me.name} color={me.color} size={28} />}
        <button type="button" onClick={() => setOpen(true)} className="flex h-8 flex-1 items-center gap-2 rounded-md border border-line bg-paper px-3 text-left text-[13px] text-muted hover:border-navy/40 hover:text-text">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M9 14 4 9l5-5" /><path d="M4 9h10a6 6 0 0 1 6 6v5" /></svg>
          Répondre
        </button>
      </div>
    );
  return (
    <div className="px-3 py-2.5">
      <Composer channelId={channelId} parentId={parentId} mentions={mentions} placeholder="Répondre dans le thread" autoFocus />
    </div>
  );
}
