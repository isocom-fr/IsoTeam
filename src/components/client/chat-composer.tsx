"use client";

/**
 * Zones de saisie des conversations (message, nouvelle conversation) : séparées de chat.tsx pour que l'éditeur
 * TipTap et le catalogue d'émojis ne soient chargés que là où l'on écrit (audit React du 23/12/2026).
 */
import { useEffect, useRef, useState } from "react";
import { useTransition } from "@/components/client/use-safe-transition";
import { useRouter } from "next/navigation";
import { sendChatMessage, openConversation } from "@/lib/actions";
import { formatBytes } from "@/lib/utils";
import { IconX } from "@/components/icons";
import { PollDialog } from "@/components/client/poll";
import { GifPreview, type Gif } from "@/components/client/expression-picker";
import { messageHtml, RichEditor, type MentionItem, type RichEditorHandle } from "@/components/client/rich-editor";
import { editLastOwn, QUOTE_EVENT } from "@/components/client/message-actions";
import { FOCUS_COMPOSER_EVENT } from "@/components/client/message-shortcuts";
import { ComposerActions, ComposerHint, useFileDrop } from "@/components/client/composer-bar";
import { useTypingPing } from "@/components/client/lotb";
import { ScheduleBanner, useScheduledEdit } from "@/components/client/schedule";
import { cancelScheduled, scheduleMessage } from "@/lib/lotb-actions";
import { errorText } from "@/lib/user-error";
import { PeoplePicker, type Person } from "@/components/client/people-picker";
import { errorOf } from "@/lib/read-json";
import { useSendKey } from "@/components/client/send-key";
import { batchTooHeavy } from "@/lib/upload-size";
import { saveDraft } from "@/lib/drafts";
import { showToast } from "@/components/client/toast";

export function ChatComposer({ conversationId, mentions, placeholder, latestHref = null }: { conversationId: string; mentions: MentionItem[]; placeholder: string; /** Ancienne page affichée : adresse des derniers messages, rejointe après un envoi */ latestHref?: string | null }) {
  const router = useRouter();
  const sendKey = useSendKey();
  const [uploading, setUploading] = useState(false);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  // Envoyé depuis une page ancienne de l'historique : on rejoint les derniers messages, où se trouve le sien.
  const showSent = () => {
    if (latestHref && alive.current) router.replace(latestHref, { scroll: false });
  };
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
  const [sending, start] = useTransition();
  const pending = sending || uploading;
  const editor = useRef<RichEditorHandle>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const canSend = (!empty || !!gif || files.length > 0) && !pending;
  const ping = useTypingPing(conversationId);
  const drop = useFileDrop((added) => setFiles((cur) => [...cur, ...added].slice(0, 10)));
  // Réponse tapée dans une notification et non partie (voir public/sw.js) : elle revient comme brouillon.
  useEffect(() => {
    if (!location.hash.startsWith("#brouillon=")) return;
    try {
      const text = decodeURIComponent(location.hash.slice("#brouillon=".length)).slice(0, 4000);
      saveDraft(`c:${conversationId}`, { html: `<p>${text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")}</p>` });
    } catch {
      /* adresse abîmée */
    }
    history.replaceState(null, "", location.pathname + location.search);
  }, [conversationId]);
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
      const heavy = batchTooHeavy(files);
      if (heavy) return setError(heavy);
      // Hors transition (audit du 28/12/2026) : pendant un long envoi, cliquer sur une autre conversation l'ouvre tout de suite.
      const typed = editor.current?.getHTML() ?? "";
      const names = files.map((f) => f.name).join(", ");
      setUploading(true);
      void (async () => {
        const fd = new FormData();
        fd.set("conversationId", conversationId);
        fd.set("html", html);
        fd.set("clientKey", sendKey.keyFor(`${html}|${files.map((f) => `${f.name}:${f.size}`).join("|")}`));
        if (important) fd.set("important", "1");
        files.forEach((f) => fd.append("files", f));
        const res = await fetch("/api/chat-upload", { method: "POST", body: fd }).catch(() => null);
        if (!res?.ok) {
          const message = res ? await errorOf(res, "L’envoi a échoué.") : "L’envoi a échoué. Vérifiez la connexion et réessayez : le texte et les fichiers sont toujours là.";
          if (alive.current) setError(message);
          else {
            if (typed) saveDraft(`c:${conversationId}`, { html: typed });
            showToast(`Fichier non envoyé (${names}). ${res ? message : "La connexion a été coupée."}`);
          }
        } else {
          sendKey.done();
          if (alive.current) {
            if (sched.editingId) {
              void cancelScheduled(sched.editingId).catch(() => {});
              sched.done();
            }
            reset();
            showSent();
          }
          router.refresh();
        }
        if (alive.current) setUploading(false);
      })();
      return;
    }
    const before = { gif, important, typed: editor.current?.getHTML() ?? "" };
    // Envoi immédiat à l'écran (la zone se vide tout de suite) ; en cas d'échec, le texte tapé revient
    // dans la zone et dans le brouillon (audit du 23/12/2026 : il était perdu).
    const restore = (message: string) => {
      // Conversation quittée pendant l'envoi : le texte est gardé en brouillon et l'échec signalé (audit du 28/12/2026).
      if (!alive.current || !editor.current) {
        if (before.typed) saveDraft(`c:${conversationId}`, { html: before.typed });
        return showToast(`Message non envoyé, gardé en brouillon dans la conversation. ${message}`);
      }
      setError(message);
      if (before.typed) {
        // Suite tapée pendant l'envoi : gardée à la suite du texte qui revient.
        editor.current.setContent(before.typed + editor.current.getHTML());
        setEmpty(false);
      }
      setGif(before.gif);
      setImportant(before.important);
    };
    const replaced = sched.editingId;
    reset();
    start(async () => {
      try {
        const res = await sendChatMessage(conversationId, html, before.important, sendKey.keyFor(html));
        if (res?.error) return restore(res.error);
        sendKey.done();
        showSent();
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

export function NewConversationForm({ people, initial, selfId }: { people: Person[]; initial: Person[]; selfId?: string }) {
  const router = useRouter();
  const [selected, setSelected] = useState<Person[]>(initial);
  const [title, setTitle] = useState("");
  /** Groupe déjà créé par un premier envoi raté : repris au nouvel essai au lieu d'en créer un second. */
  const opened = useRef<string | null>(null);
  const sendKey = useSendKey();
  const [empty, setEmpty] = useState(true);
  const [gif, setGif] = useState<Gif | null>(null);
  const [format, setFormat] = useState(false);
  const [important, setImportant] = useState(false);
  const [files, setFiles] = useState<File[]>([]);
  const [scheduleAt, setScheduleAt] = useState<Date | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Hors transition : pendant un long envoi de fichiers, le reste de l'application répond (audit du 28/12/2026).
  const [pending, setPending] = useState(false);
  const start = (fn: () => Promise<void>) => {
    setPending(true);
    void fn()
      .catch((e) => setError(errorText(e, "L’envoi a échoué. Vérifiez la connexion et réessayez.")))
      .finally(() => setPending(false));
  };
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
      const heavy = files.length ? batchTooHeavy(files) : null;
      if (heavy) return setError(heavy);
      const conv = await openConversation(selected.map((p) => p.id), others.length > 1 ? title : null, opened.current);
      if (conv.error || !conv.conversationId) return setError(conv.error ?? "Conversation impossible.");
      const conversationId = conv.conversationId;
      if (others.length > 1) opened.current = conversationId;
      if (scheduleAt) {
        const res = await scheduleMessage({ conversationId }, { html, sendAt: scheduleAt.toISOString(), important });
        if (res.error) return setError(res.error);
      } else if (files.length) {
        const fd = new FormData();
        fd.set("conversationId", conversationId);
        fd.set("html", html);
        fd.set("clientKey", sendKey.keyFor(`${html}|${files.map((f) => `${f.name}:${f.size}`).join("|")}`));
        if (important) fd.set("important", "1");
        files.forEach((f) => fd.append("files", f));
        const res = await fetch("/api/chat-upload", { method: "POST", body: fd }).catch(() => null);
        if (!res) return setError("L’envoi a échoué. Vérifiez la connexion et réessayez.");
        if (!res.ok) return setError(await errorOf(res, "L’envoi a échoué."));
      } else {
        const res = await sendChatMessage(conversationId, html, important, sendKey.keyFor(html));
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
