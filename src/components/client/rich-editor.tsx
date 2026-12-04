"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { EditorContent, Extension, useEditor, useEditorState, type Editor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import Mention from "@tiptap/extension-mention";
import { Placeholder } from "@tiptap/extensions";
import { initials } from "@/lib/utils";

/** Élément proposé après « @ » : une personne, @canal / @équipe ou un groupe de l'administrateur. */
export type MentionItem = { id: string; label: string; hint?: string; color?: string };

export type RichEditorHandle = {
  insertText: (text: string) => void;
  clear: () => void;
  focus: () => void;
  getHTML: () => string;
  isEmpty: () => boolean;
};

type Suggest = { items: MentionItem[]; index: number; command: (item: { id: string; label: string }) => void };

function matches(items: MentionItem[], query: string) {
  const q = query.toLowerCase();
  return items
    .filter((m) => m.label.toLowerCase().startsWith(q) || m.label.toLowerCase().split(/[\s-]+/).some((w) => w.startsWith(q)))
    .slice(0, 7);
}

/**
 * Éditeur de message riche (gras, italique, listes, citations, liens…) avec suggestions @mention.
 * Entrée envoie, Maj+Entrée va à la ligne ; dans une liste, Entrée crée un nouvel élément (Ctrl+Entrée envoie).
 * Le HTML produit est nettoyé côté serveur avant d'être enregistré : rien de ce qui vient d'ici n'est pris tel quel.
 */
export function RichEditor({
  id,
  initialHtml = "",
  items = [],
  placeholder,
  onSubmit,
  onEmptyChange,
  autoFocus,
  handleRef,
  toolbar,
  minHeight = 40,
}: {
  id: string;
  initialHtml?: string;
  items?: MentionItem[];
  placeholder: string;
  onSubmit: () => void;
  onEmptyChange?: (empty: boolean) => void;
  autoFocus?: boolean;
  handleRef?: React.RefObject<RichEditorHandle | null>;
  /** Barre de mise en forme visible */
  toolbar?: boolean;
  minHeight?: number;
}) {
  const [suggest, setSuggest] = useState<Suggest | null>(null);
  const suggestRef = useRef<Suggest | null>(null);
  const itemsRef = useRef(items);
  const submitRef = useRef(onSubmit);
  const emptyRef = useRef(onEmptyChange);
  useEffect(() => {
    itemsRef.current = items;
    submitRef.current = onSubmit;
    emptyRef.current = onEmptyChange;
  });

  /* eslint-disable react-hooks/refs -- les refs ne sont lues que dans les rappels de tiptap (frappe, suggestions), jamais pendant le rendu */
  const extensions = useMemo(() => {
    const SubmitOnEnter = Extension.create({
      name: "submitOnEnter",
      // Avant le clavier de base (Entrée = nouveau paragraphe) ; quand la liste @ est ouverte, on laisse la main aux suggestions.
      priority: 1000,
      addKeyboardShortcuts() {
        return {
          Enter: ({ editor }) => {
            if (suggestRef.current?.items.length) return false;
            if (editor.isActive("listItem") || editor.isActive("codeBlock")) return false;
            submitRef.current();
            return true;
          },
          "Mod-Enter": () => {
            submitRef.current();
            return true;
          },
        };
      },
    });
    const show = (next: Suggest | null) => {
      suggestRef.current = next;
      setSuggest(next);
    };
    const update = (p: { items: MentionItem[]; command: Suggest["command"] }) =>
      show(p.items.length ? { items: p.items, index: 0, command: p.command } : null);
    return [
      StarterKit.configure({
        heading: { levels: [2, 3] },
        horizontalRule: false,
        link: { openOnClick: false, autolink: true, defaultProtocol: "https", protocols: ["http", "https", "mailto"] },
      }),
      Placeholder.configure({ placeholder }),
      Mention.configure({
        suggestion: {
          char: "@",
          items: ({ query }) => matches(itemsRef.current, query),
          render: () => ({
            onStart: update,
            onUpdate: update,
            onExit: () => show(null),
            onKeyDown: ({ event }) => {
              const s = suggestRef.current;
              if (!s?.items.length) return false;
              if (event.key === "ArrowDown" || event.key === "ArrowUp") {
                const n = s.items.length;
                const index = (s.index + (event.key === "ArrowDown" ? 1 : n - 1)) % n;
                show({ ...s, index });
                return true;
              }
              if (event.key === "Enter" || event.key === "Tab") {
                const it = s.items[s.index];
                s.command({ id: it.id, label: it.label });
                return true;
              }
              if (event.key === "Escape") {
                show(null);
                return true;
              }
              return false;
            },
          }),
        },
      }),
      SubmitOnEnter,
    ];
    // Le texte d'aide ne change pas pendant la vie de l'éditeur.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  /* eslint-enable react-hooks/refs */

  const editor = useEditor({
    immediatelyRender: false,
    extensions,
    content: initialHtml,
    autofocus: autoFocus ? "end" : false,
    editorProps: {
      attributes: {
        id,
        role: "textbox",
        "aria-multiline": "true",
        "aria-label": placeholder,
        class: "rich rich-input max-h-72 overflow-y-auto px-3 py-2.5 text-[14px] leading-relaxed outline-none",
        style: `min-height:${minHeight}px`,
      },
    },
    onUpdate: ({ editor }) => emptyRef.current?.(editor.isEmpty),
  });

  useEffect(() => {
    if (!handleRef || !editor) return;
    handleRef.current = {
      insertText: (text) => editor.chain().focus().insertContent(text).run(),
      clear: () => editor.commands.clearContent(true),
      focus: () => editor.commands.focus("end"),
      getHTML: () => (editor.isEmpty ? "" : editor.getHTML()),
      isEmpty: () => editor.isEmpty,
    };
    return () => { handleRef.current = null; };
  }, [editor, handleRef]);

  return (
    <div className="relative">
      {toolbar && editor && <Toolbar editor={editor} />}
      {editor ? <EditorContent editor={editor} /> : <div className="px-3 py-2.5 text-[14px] text-muted/80" style={{ minHeight }}>{placeholder}</div>}
      {suggest && suggest.items.length > 0 && (
        <ul role="listbox" aria-label="Mentions" className="absolute bottom-full left-2 z-40 mb-1 w-72 overflow-hidden rounded-md border border-line bg-white py-1 shadow-lg">
          {suggest.items.map((m, i) => (
            <li key={m.id} role="option" aria-selected={i === suggest.index}>
              <button
                type="button"
                onMouseDown={(e) => { e.preventDefault(); suggest.command({ id: m.id, label: m.label }); }}
                className={`flex w-full items-center gap-2 px-3 py-1.5 text-left text-sm ${i === suggest.index ? "bg-navy-50" : "hover:bg-paper"}`}
              >
                <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[10px] font-semibold text-white" style={{ background: m.color ?? "#1e3151" }}>
                  {m.color ? initials(m.label) : "@"}
                </span>
                <span className="min-w-0 flex-1 truncate">{m.label}</span>
                {m.hint && <span className="shrink-0 text-xs text-muted">{m.hint}</span>}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

const FORMATS = [
  { key: "bold", label: "Gras (Ctrl+B)", icon: <b>G</b>, run: (e: Editor) => e.chain().focus().toggleBold().run() },
  { key: "italic", label: "Italique (Ctrl+I)", icon: <i className="font-serif">I</i>, run: (e: Editor) => e.chain().focus().toggleItalic().run() },
  { key: "underline", label: "Souligné (Ctrl+U)", icon: <u>S</u>, run: (e: Editor) => e.chain().focus().toggleUnderline().run() },
  { key: "strike", label: "Barré", icon: <s>ab</s>, run: (e: Editor) => e.chain().focus().toggleStrike().run() },
  { key: "heading", label: "Titre", icon: <span className="font-bold">T</span>, run: (e: Editor) => e.chain().focus().toggleHeading({ level: 3 }).run() },
  { key: "bulletList", label: "Liste à puces", icon: <span>•≡</span>, run: (e: Editor) => e.chain().focus().toggleBulletList().run() },
  { key: "orderedList", label: "Liste numérotée", icon: <span>1.</span>, run: (e: Editor) => e.chain().focus().toggleOrderedList().run() },
  { key: "blockquote", label: "Citation", icon: <span className="font-serif text-base leading-none">“</span>, run: (e: Editor) => e.chain().focus().toggleBlockquote().run() },
  { key: "code", label: "Code", icon: <span className="font-mono text-[11px]">{"</>"}</span>, run: (e: Editor) => e.chain().focus().toggleCode().run() },
] as const;

function Toolbar({ editor }: { editor: Editor }) {
  const active = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      ...Object.fromEntries(FORMATS.map((f) => [f.key, f.key === "heading" ? e.isActive("heading", { level: 3 }) : e.isActive(f.key)])),
      link: e.isActive("link"),
    }) as Record<string, boolean>,
  });
  const btn = "inline-flex h-7 min-w-7 items-center justify-center rounded px-1.5 text-[13px] text-text/80 hover:bg-black/5 aria-pressed:bg-navy-50 aria-pressed:text-navy";
  return (
    <div role="toolbar" aria-label="Mise en forme" className="flex flex-wrap items-center gap-0.5 border-b border-line px-1.5 py-1">
      {FORMATS.map((f) => (
        <button key={f.key} type="button" title={f.label} aria-label={f.label} aria-pressed={!!active?.[f.key]} className={btn} onMouseDown={(e) => { e.preventDefault(); f.run(editor); }}>
          {f.icon}
        </button>
      ))}
      <button
        type="button"
        title="Lien"
        aria-label="Lien"
        aria-pressed={!!active?.link}
        className={btn}
        onMouseDown={(e) => {
          e.preventDefault();
          if (editor.isActive("link")) {
            editor.chain().focus().extendMarkRange("link").unsetLink().run();
            return;
          }
          const url = window.prompt("Adresse du lien (https://…)")?.trim();
          if (!url) return;
          const href = /^(https?:|mailto:)/i.test(url) ? url : `https://${url}`;
          if (editor.state.selection.empty) editor.chain().focus().insertContent({ type: "text", text: url, marks: [{ type: "link", attrs: { href } }] }).run();
          else editor.chain().focus().extendMarkRange("link").setLink({ href }).run();
        }}
      >
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7" /><path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7" /></svg>
      </button>
      <button type="button" title="Effacer la mise en forme" aria-label="Effacer la mise en forme" className={btn} onMouseDown={(e) => { e.preventDefault(); editor.chain().focus().unsetAllMarks().clearNodes().run(); }}>
        <span className="text-[12px]">Tx</span>
      </button>
    </div>
  );
}

/** Bouton « Mise en forme » (affiche ou masque la barre), comme dans Teams. */
export function FormatToggle({ on, onToggle }: { on: boolean; onToggle: () => void }) {
  return (
    <button type="button" onClick={onToggle} aria-pressed={on} aria-label="Mise en forme" title="Mise en forme" className="rounded p-1.5 text-muted hover:bg-black/5 hover:text-text aria-pressed:bg-navy-50 aria-pressed:text-navy">
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 20h7" /><path d="M7.5 20 12 5l4.5 15" /><path d="M9 15h6" /><path d="M16 4l4 4-6 6" /></svg>
    </button>
  );
}

/** Bouton « Important » : le message est mis en évidence chez tout le monde. */
export function ImportantToggle({ on, onToggle }: { on: boolean; onToggle: () => void }) {
  return (
    <button type="button" onClick={onToggle} aria-pressed={on} aria-label="Marquer comme important" title="Important" className="rounded p-1.5 text-muted hover:bg-black/5 hover:text-text aria-pressed:bg-red-50 aria-pressed:text-red-700">
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M12 7v6" /><path d="M12 16.5v.5" /></svg>
    </button>
  );
}

/** HTML final d'un message : texte de l'éditeur, puis GIF éventuel sur sa propre ligne. */
export function messageHtml(editorHtml: string, gifUrls: string[]) {
  const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
  return editorHtml + gifUrls.map((u) => `<p><img src="${esc(u)}" alt="GIF"></p>`).join("");
}
