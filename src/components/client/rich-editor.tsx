"use client";

import { Avatar } from "@/components/ui";

import { useEffect, useMemo, useRef, useState } from "react";
import { EditorContent, Extension, useEditor, useEditorState, type Editor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import Mention from "@tiptap/extension-mention";
import { Placeholder } from "@tiptap/extensions";
import { BackgroundColor, Color, FontSize, TextStyle } from "@tiptap/extension-text-style";
import { ALargeSmall, Baseline, Bold, Ellipsis, Highlighter, Italic, Link2, List, ListOrdered, Quote, RemoveFormatting, SquareCode, Strikethrough, Trash2, Type, Underline, type LucideIcon } from "lucide-react";
import { FONT_COLORS, FONT_SIZES, HIGHLIGHTS } from "@/lib/rich-styles";
import { clearDraft, loadDraft, saveDraft } from "@/lib/drafts";

import type { MentionItem, RichEditorHandle } from "@/components/client/rich-editor-bits";

export type { MentionItem, RichEditorHandle };
export { FormatToggle, ImportantToggle, messageHtml } from "@/components/client/rich-editor-bits";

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
  draftKey,
  onArrowUpEmpty,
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
  /** Brouillon gardé dans le navigateur pour cette cible (voir lib/drafts) */
  draftKey?: string;
  /** Flèche ↑ dans une zone vide (liste de mentions fermée) : modifier son dernier message */
  onArrowUpEmpty?: () => void;
}) {
  const [suggest, setSuggest] = useState<Suggest | null>(null);
  const suggestRef = useRef<Suggest | null>(null);
  const itemsRef = useRef(items);
  const submitRef = useRef(onSubmit);
  const emptyRef = useRef(onEmptyChange);
  const arrowUpRef = useRef(onArrowUpEmpty);
  const draftRef = useRef(draftKey);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    itemsRef.current = items;
    submitRef.current = onSubmit;
    emptyRef.current = onEmptyChange;
    arrowUpRef.current = onArrowUpEmpty;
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
          ArrowUp: ({ editor }) => {
            if (!arrowUpRef.current || suggestRef.current?.items.length || !editor.isEmpty) return false;
            arrowUpRef.current();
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
      TextStyle,
      Color,
      BackgroundColor,
      FontSize,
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
      },
    },
    onUpdate: ({ editor }) => {
      emptyRef.current?.(editor.isEmpty);
      // Brouillon : enregistré 400 ms après la dernière frappe.
      const key = draftRef.current;
      if (!key) return;
      if (saveTimer.current) clearTimeout(saveTimer.current);
      saveTimer.current = setTimeout(() => saveDraft(key, { html: editor.isEmpty ? "" : editor.getHTML() }), 400);
    },
  });

  // Brouillon : restauré à l'ouverture et à chaque changement de cible (autre conversation).
  useEffect(() => {
    if (!editor) return;
    const previous = draftRef.current;
    draftRef.current = draftKey;
    if (!draftKey) return;
    if (saveTimer.current) {
      clearTimeout(saveTimer.current);
      saveTimer.current = null;
      if (previous && previous !== draftKey) saveDraft(previous, { html: editor.isEmpty ? "" : editor.getHTML() });
    }
    const d = loadDraft(draftKey);
    if (d?.html) editor.commands.setContent(d.html, { emitUpdate: false });
    else if (previous && previous !== draftKey) editor.commands.clearContent(false);
    emptyRef.current?.(editor.isEmpty);
  }, [editor, draftKey]);

  useEffect(() => {
    if (!handleRef || !editor) return;
    handleRef.current = {
      insertText: (text) => editor.chain().focus().insertContent(text).run(),
      insertQuote: (html) => editor.chain().focus("start").insertContentAt(0, html).focus("end").run(),
      clear: () => {
        editor.commands.clearContent(true);
        if (saveTimer.current) clearTimeout(saveTimer.current);
        if (draftRef.current) clearDraft(draftRef.current);
      },
      focus: () => editor.commands.focus("end"),
      getHTML: () => (editor.isEmpty ? "" : editor.getHTML()),
      isEmpty: () => editor.isEmpty,
    };
    return () => { handleRef.current = null; };
  }, [editor, handleRef]);

  return (
    <div className="relative">
      {toolbar && editor && <Toolbar editor={editor} />}
      {/* La zone s'agrandit quand la mise en forme est affichée, comme dans Teams. */}
      {editor ? <EditorContent editor={editor} className="[&_.rich-input]:min-h-[var(--mh)]" style={{ "--mh": `${minHeight}px` } as React.CSSProperties} /> : <div className="px-3 py-2.5 text-[14px] text-muted/80" style={{ minHeight }}>{placeholder}</div>}
      {suggest && suggest.items.length > 0 && (
        <ul role="listbox" aria-label="Mentions" className="absolute bottom-full left-2 z-40 mb-1 w-72 overflow-hidden rounded-md border border-line bg-white py-1 shadow-lg">
          {suggest.items.map((m, i) => (
            <li key={m.id} role="option" aria-selected={i === suggest.index}>
              <button
                type="button"
                onMouseDown={(e) => { e.preventDefault(); suggest.command({ id: m.id, label: m.label }); }}
                className={`flex w-full items-center gap-2 px-3 py-1.5 text-left text-sm ${i === suggest.index ? "bg-navy-50" : "hover:bg-paper"}`}
              >
                {m.color ? (
                  <Avatar id={m.id} name={m.label} color={m.color} size={24} />
                ) : (
                  <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-navy text-[10px] font-semibold text-white">@</span>
                )}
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

type Fmt = { key: string; label: string; icon: LucideIcon; run: (e: Editor) => void };
const GROUPS: Fmt[][] = [
  [
    { key: "bold", label: "Gras (Ctrl+B)", icon: Bold, run: (e) => e.chain().focus().toggleBold().run() },
    { key: "italic", label: "Italique (Ctrl+I)", icon: Italic, run: (e) => e.chain().focus().toggleItalic().run() },
    { key: "underline", label: "Souligné (Ctrl+U)", icon: Underline, run: (e) => e.chain().focus().toggleUnderline().run() },
    { key: "strike", label: "Barré", icon: Strikethrough, run: (e) => e.chain().focus().toggleStrike().run() },
  ],
  [
    { key: "bulletList", label: "Liste à puces", icon: List, run: (e) => e.chain().focus().toggleBulletList().run() },
    { key: "orderedList", label: "Liste numérotée", icon: ListOrdered, run: (e) => e.chain().focus().toggleOrderedList().run() },
  ],
];
const btn = "inline-flex h-8 min-w-8 items-center justify-center rounded text-text/80 hover:bg-black/5 aria-pressed:bg-navy-50 aria-pressed:text-navy aria-expanded:bg-black/5";
const Sep = () => <span className="mx-1 h-5 w-px bg-line" aria-hidden />;

/** Petit menu déroulant de la barre de mise en forme (surlignage, couleur, taille, autres). */
function Drop({ label, icon: Icon, children }: { label: string; icon: LucideIcon; children: (close: () => void) => React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("mousedown", onDown); document.removeEventListener("keydown", onKey); };
  }, [open]);
  return (
    <div ref={ref} className="relative">
      <button type="button" title={label} aria-label={label} aria-expanded={open} className={btn} onMouseDown={(e) => { e.preventDefault(); setOpen(!open); }}>
        <Icon size={18} strokeWidth={1.75} aria-hidden />
      </button>
      {open && <div className="absolute left-0 top-full z-40 mt-1 rounded-lg border border-line bg-white p-2 shadow-xl">{children(() => setOpen(false))}</div>}
    </div>
  );
}

function Swatches({ colors, onPick, onClear, clearLabel }: { colors: readonly { name: string; value: string }[]; onPick: (v: string) => void; onClear: () => void; clearLabel: string }) {
  return (
    <div className="w-44">
      <div className="grid grid-cols-6 gap-1.5">
        {colors.map((c) => (
          <button key={c.value} type="button" title={c.name} aria-label={c.name} className="h-6 w-6 rounded border border-line hover:scale-110" style={{ background: c.value }} onMouseDown={(e) => { e.preventDefault(); onPick(c.value); }} />
        ))}
      </div>
      <button type="button" className="mt-2 w-full rounded px-2 py-1 text-left text-xs hover:bg-paper" onMouseDown={(e) => { e.preventDefault(); onClear(); }}>{clearLabel}</button>
    </div>
  );
}

/** Barre de mise en forme, dans l'ordre de Teams. */
function Toolbar({ editor }: { editor: Editor }) {
  const active = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      ...Object.fromEntries(GROUPS.flat().map((f) => [f.key, e.isActive(f.key)])),
      blockquote: e.isActive("blockquote"),
      link: e.isActive("link"),
      code: e.isActive("code") || e.isActive("codeBlock"),
    }) as Record<string, boolean>,
  });
  const press = (fn: () => void) => (e: React.MouseEvent) => { e.preventDefault(); fn(); };
  const link = () => {
    if (editor.isActive("link")) {
      editor.chain().focus().extendMarkRange("link").unsetLink().run();
      return;
    }
    const url = window.prompt("Adresse du lien (https://…)")?.trim();
    if (!url) return;
    const href = /^(https?:|mailto:)/i.test(url) ? url : `https://${url}`;
    if (editor.state.selection.empty) editor.chain().focus().insertContent({ type: "text", text: url, marks: [{ type: "link", attrs: { href } }] }).run();
    else editor.chain().focus().extendMarkRange("link").setLink({ href }).run();
  };
  return (
    <div role="toolbar" aria-label="Mise en forme" className="flex flex-wrap items-center gap-0.5 px-2 pt-2">
      {GROUPS.map((g, i) => (
        <span key={i} className="flex items-center gap-0.5">
          {i > 0 && <Sep />}
          {g.map((f) => (
            <button key={f.key} type="button" title={f.label} aria-label={f.label} aria-pressed={!!active?.[f.key]} className={btn} onMouseDown={press(() => f.run(editor))}>
              <f.icon size={18} strokeWidth={f.key === "bold" ? 2.6 : 1.75} aria-hidden />
            </button>
          ))}
        </span>
      ))}
      <Sep />
      <Drop label="Surligner" icon={Highlighter}>
        {(close) => <Swatches colors={HIGHLIGHTS} clearLabel="Aucun surlignage" onPick={(v) => { editor.chain().focus().setBackgroundColor(v).run(); close(); }} onClear={() => { editor.chain().focus().unsetBackgroundColor().run(); close(); }} />}
      </Drop>
      <Drop label="Couleur de police" icon={Baseline}>
        {(close) => <Swatches colors={FONT_COLORS} clearLabel="Couleur automatique" onPick={(v) => { editor.chain().focus().setColor(v).run(); close(); }} onClear={() => { editor.chain().focus().unsetColor().run(); close(); }} />}
      </Drop>
      <Drop label="Taille de police" icon={ALargeSmall}>
        {(close) => (
          <ul className="w-36">
            {FONT_SIZES.map((f) => (
              <li key={f.name}>
                <button type="button" className="w-full rounded px-2 py-1 text-left hover:bg-paper" style={{ fontSize: f.value ?? undefined }} onMouseDown={press(() => { if (f.value) editor.chain().focus().setFontSize(f.value).run(); else editor.chain().focus().unsetFontSize().run(); close(); })}>
                  {f.name}
                </button>
              </li>
            ))}
          </ul>
        )}
      </Drop>
      <Sep />
      <button type="button" title="Citation" aria-label="Citation" aria-pressed={!!active?.blockquote} className={btn} onMouseDown={press(() => editor.chain().focus().toggleBlockquote().run())}>
        <Quote size={18} strokeWidth={1.75} aria-hidden />
      </button>
      <button type="button" title="Insérer un lien" aria-label="Insérer un lien" aria-pressed={!!active?.link} className={btn} onMouseDown={press(link)}>
        <Link2 size={18} strokeWidth={1.75} aria-hidden />
      </button>
      <button type="button" title="Code" aria-label="Code" aria-pressed={!!active?.code} className={btn} onMouseDown={press(() => (editor.state.selection.empty ? editor.chain().focus().toggleCodeBlock().run() : editor.chain().focus().toggleCode().run()))}>
        <SquareCode size={18} strokeWidth={1.75} aria-hidden />
      </button>
      <Drop label="Plus d'options" icon={Ellipsis}>
        {(close) => (
          <ul className="w-56 text-sm">
            <li><button type="button" className="flex w-full items-center gap-2 rounded px-2 py-1.5 hover:bg-paper" onMouseDown={press(() => { editor.chain().focus().toggleHeading({ level: 3 }).run(); close(); })}><Type size={16} aria-hidden />Titre</button></li>
            <li><button type="button" className="flex w-full items-center gap-2 rounded px-2 py-1.5 hover:bg-paper" onMouseDown={press(() => { editor.chain().focus().unsetAllMarks().clearNodes().run(); close(); })}><RemoveFormatting size={16} aria-hidden />Effacer la mise en forme</button></li>
          </ul>
        )}
      </Drop>
      <button type="button" title="Ignorer le brouillon" aria-label="Ignorer le brouillon" className={`${btn} ml-auto`} onMouseDown={press(() => editor.chain().clearContent(true).focus().run())}>
        <Trash2 size={18} strokeWidth={1.75} aria-hidden />
      </button>
    </div>
  );
}
