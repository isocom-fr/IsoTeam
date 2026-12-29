"use client";

import { Avatar } from "@/components/ui";

import { useEffect, useMemo, useRef, useState } from "react";
import { EditorContent, Extension, useEditor, useEditorState, type Editor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import Mention from "@tiptap/extension-mention";
import { Placeholder } from "@tiptap/extensions";
import { BackgroundColor, Color, FontSize, TextStyle } from "@tiptap/extension-text-style";
import { TableKit } from "@tiptap/extension-table";
import Subscript from "@tiptap/extension-subscript";
import Superscript from "@tiptap/extension-superscript";
import { Suggestion } from "@tiptap/suggestion";
import { PluginKey } from "@tiptap/pm/state";
import { Emoji } from "@/components/emoji";
import { usePrefs } from "@/components/client/prefs";
import { ALargeSmall, Baseline, Bold, Ellipsis, Heading1, Heading2, Heading3, Highlighter, IndentDecrease, IndentIncrease, Italic, Link2, List, ListOrdered, Minus, Pilcrow, Quote, RemoveFormatting, SquareCode, Strikethrough, Subscript as SubIcon, Superscript as SupIcon, Table as TableIcon, Trash2, Underline, type LucideIcon } from "lucide-react";
import { FONT_COLORS, FONT_SIZES, HIGHLIGHTS } from "@/lib/rich-styles";
import { clearDraft, loadDraft, saveDraft } from "@/lib/drafts";

import type { MentionItem, RichEditorHandle } from "@/components/client/rich-editor-bits";

export type { MentionItem, RichEditorHandle };
export { FormatToggle, ImportantToggle, messageHtml } from "@/components/client/rich-editor-bits";

type Suggest = { items: MentionItem[]; index: number; command: (item: { id: string; label: string }) => void };
type EmojiItem = { emoji: string; label: string };
type EmojiSuggest = { items: EmojiItem[]; index: number; command: (item: EmojiItem) => void };

function matches(items: MentionItem[], query: string) {
  const q = query.toLowerCase();
  return items
    .filter((m) => m.label.toLowerCase().startsWith(q) || m.label.toLowerCase().split(/[\s-]+/).some((w) => w.startsWith(q)))
    .slice(0, 7);
}

/**
 * Éditeur de message riche (gras, italique, listes, citations, liens…) avec suggestions @mention.
 * Entrée envoie, Maj+Entrée va à la ligne (ou l'inverse : réglage « Entrée passe à la ligne, Ctrl+Entrée envoie ») ;
 * dans une liste, un tableau ou un bloc de code, Entrée crée une nouvelle ligne (Ctrl+Entrée envoie).
 * « : » suivi de 2 lettres propose des émojis ; tableaux, titres, exposant, indice, ligne horizontale, retrait.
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
  toolbarExtra,
  minHeight = 40,
  draftKey,
  onArrowUpEmpty,
  onReady,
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
  /** Boutons ajoutés à la barre de mise en forme, avant « … » (mégaphone de la nouvelle publication, comme dans Teams) */
  toolbarExtra?: React.ReactNode;
  minHeight?: number;
  /** Brouillon gardé dans le navigateur pour cette cible (voir lib/drafts) */
  draftKey?: string;
  /** Flèche ↑ dans une zone vide (liste de mentions fermée) : modifier son dernier message */
  onArrowUpEmpty?: () => void;
  /** Éditeur prêt (handleRef rempli) : l'éditeur est chargé à la demande, une citation peut arriver avant lui. */
  onReady?: () => void;
}) {
  const [suggest, setSuggest] = useState<Suggest | null>(null);
  const suggestRef = useRef<Suggest | null>(null);
  const [emojiSuggest, setEmojiSuggest] = useState<EmojiSuggest | null>(null);
  const emojiRef = useRef<EmojiSuggest | null>(null);
  const prefs = usePrefs();
  const enterSendsRef = useRef(prefs.enterSends);
  const [tableMenu, setTableMenu] = useState<{ x: number; y: number } | null>(null);
  const itemsRef = useRef(items);
  const submitRef = useRef(onSubmit);
  const emptyRef = useRef(onEmptyChange);
  const arrowUpRef = useRef(onArrowUpEmpty);
  const readyRef = useRef(onReady);
  useEffect(() => {
    readyRef.current = onReady;
  });
  const draftRef = useRef(draftKey);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    itemsRef.current = items;
    submitRef.current = onSubmit;
    emptyRef.current = onEmptyChange;
    arrowUpRef.current = onArrowUpEmpty;
    enterSendsRef.current = prefs.enterSends;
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
            if (suggestRef.current?.items.length || emojiRef.current?.items.length) return false;
            if (!enterSendsRef.current) return false;
            // Téléphone, tablette : Entrée va à la ligne, comme dans Teams mobile ; le bouton envoie.
            if (window.matchMedia("(pointer: coarse)").matches) return false;
            if (editor.isActive("listItem") || editor.isActive("codeBlock") || editor.isActive("table")) return false;
            submitRef.current();
            return true;
          },
          // Entrée passe à la ligne (réglage) : Maj+Entrée garde son comportement, Ctrl+Entrée envoie.
          "Mod-Alt-=": ({ editor }) => editor.isActive("table") && editor.chain().focus().addRowAfter().run(),
          "Mod-Alt--": ({ editor }) => editor.isActive("table") && editor.chain().focus().deleteRow().run(),
          // Bloc de code (lot D3), raccourci de Teams.
          "Mod-Alt-Shift-c": ({ editor }) => editor.chain().focus().toggleCodeBlock().run(),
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
    const showEmoji = (next: EmojiSuggest | null) => {
      emojiRef.current = next;
      setEmojiSuggest(next);
    };
    const updateEmoji = (p: { items: EmojiItem[]; command: EmojiSuggest["command"] }) =>
      showEmoji(p.items.length ? { items: p.items, index: 0, command: p.command } : null);
    /** « : » suivi d'au moins 2 lettres : suggestions d'émojis (mots-clés français et codes anglais usuels). */
    const EmojiCodes = Extension.create({
      name: "emojiCodes",
      addProseMirrorPlugins() {
        return [
          Suggestion<EmojiItem, EmojiItem>({
            editor: this.editor,
            pluginKey: new PluginKey("emojiCodes"),
            char: ":",
            allowSpaces: false,
            // Catalogue chargé à la première suggestion seulement (140 Ko, audit React du 23/12/2026).
            items: async ({ query }) => (query.length >= 2 ? (await import("@/lib/emoji-codes")).emojiSuggestions(query, 7) : []),
            command: ({ editor, range, props }) => {
              editor.chain().focus().insertContentAt(range, props.emoji + " ").run();
            },
            render: () => ({
              onStart: updateEmoji,
              onUpdate: updateEmoji,
              onExit: () => showEmoji(null),
              onKeyDown: ({ event }) => {
                const s = emojiRef.current;
                if (!s?.items.length) return false;
                if (event.key === "ArrowDown" || event.key === "ArrowUp") {
                  const n = s.items.length;
                  showEmoji({ ...s, index: (s.index + (event.key === "ArrowDown" ? 1 : n - 1)) % n });
                  return true;
                }
                if (event.key === "Enter" || event.key === "Tab") {
                  s.command(s.items[s.index]);
                  return true;
                }
                if (event.key === "Escape") {
                  showEmoji(null);
                  return true;
                }
                return false;
              },
            }),
          }),
        ];
      },
    });
    return [
      StarterKit.configure({
        heading: { levels: [1, 2, 3] },
        link: { openOnClick: false, autolink: true, defaultProtocol: "https", protocols: ["http", "https", "mailto"] },
      }),
      Placeholder.configure({ placeholder }),
      TextStyle,
      Color,
      BackgroundColor,
      FontSize,
      // Exposant Ctrl+Maj+=, indice Ctrl+= (raccourcis de Teams).
      Superscript.extend({ addKeyboardShortcuts: () => ({ "Mod-Shift-=": ({ editor }) => editor.commands.toggleSuperscript(), "Mod-+": ({ editor }) => editor.commands.toggleSuperscript() }) }),
      Subscript.extend({ addKeyboardShortcuts: () => ({ "Mod-=": ({ editor }) => editor.commands.toggleSubscript() }) }),
      TableKit.configure({ table: { resizable: false } }),
      EmojiCodes,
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
      saveTimer.current = setTimeout(() => {
        saveTimer.current = null;
        saveDraft(key, { html: editor.isEmpty ? "" : editor.getHTML() });
      }, 400);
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

  // Conversation quittée moins de 400 ms après la dernière frappe : le brouillon est enregistré tout de suite.
  useEffect(() => {
    if (!editor) return;
    return () => {
      if (!saveTimer.current) return;
      clearTimeout(saveTimer.current);
      saveTimer.current = null;
      if (draftRef.current && !editor.isDestroyed) saveDraft(draftRef.current, { html: editor.isEmpty ? "" : editor.getHTML() });
    };
  }, [editor]);

  useEffect(() => {
    if (!handleRef || !editor) return;
    handleRef.current = {
      insertText: (text) => editor.chain().focus().insertContent(text).run(),
      insertQuote: (html) => editor.chain().focus("start").insertContentAt(0, html).focus("end").run(),
      clear: () => {
        editor.commands.clearContent(true);
        if (saveTimer.current) clearTimeout(saveTimer.current);
        saveTimer.current = null;
        if (draftRef.current) clearDraft(draftRef.current);
      },
      focus: () => editor.commands.focus("end"),
      getHTML: () => (editor.isEmpty ? "" : editor.getHTML()),
      isEmpty: () => editor.isEmpty,
      setContent: (html) => {
        // emitUpdate : le contenu remis (message planifié, envoi échoué) est aussi gardé en brouillon.
        editor.chain().setContent(html, { emitUpdate: true }).focus("end").run();
        emptyRef.current?.(editor.isEmpty);
      },
    };
    readyRef.current?.();
    return () => { handleRef.current = null; };
  }, [editor, handleRef]);

  return (
    <div
      className="relative"
      onContextMenu={(e) => {
        // Clic droit dans un tableau : lignes et colonnes.
        if (!editor || !(e.target as HTMLElement).closest(".rich-input td, .rich-input th")) return;
        e.preventDefault();
        setTableMenu({ x: e.clientX, y: e.clientY });
      }}
    >
      {toolbar && editor && <Toolbar editor={editor} extra={toolbarExtra} />}
      {/* La zone s'agrandit quand la mise en forme est affichée, comme dans Teams. */}
      {editor ? <EditorContent editor={editor} className="[&_.rich-input]:min-h-[var(--mh)]" style={{ "--mh": `${minHeight}px` } as React.CSSProperties} /> : <div className="px-3 py-2.5 text-[14px] text-muted/80" style={{ minHeight }}>{placeholder}</div>}
      {tableMenu && editor && <TableMenu editor={editor} at={tableMenu} onClose={() => setTableMenu(null)} />}
      {emojiSuggest && emojiSuggest.items.length > 0 && (
        <ul role="listbox" aria-label="Émojis" className="absolute bottom-full left-2 z-40 mb-1 w-72 overflow-hidden rounded-md border border-line bg-white py-1 shadow-lg">
          {emojiSuggest.items.map((m, i) => (
            <li key={m.emoji + m.label} role="option" aria-selected={i === emojiSuggest.index}>
              <button
                type="button"
                onMouseDown={keep} onClick={() => { emojiSuggest.command(m); }}
                className={`flex w-full items-center gap-2 px-3 py-1.5 text-left text-sm ${i === emojiSuggest.index ? "bg-navy-50" : "hover:bg-paper"}`}
              >
                <Emoji e={m.emoji} size={20} />
                <span className="min-w-0 flex-1 truncate">{m.label}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {suggest && suggest.items.length > 0 && (
        <ul role="listbox" aria-label="Mentions" className="absolute bottom-full left-2 z-40 mb-1 w-72 overflow-hidden rounded-md border border-line bg-white py-1 shadow-lg">
          {suggest.items.map((m, i) => (
            <li key={m.id} role="option" aria-selected={i === suggest.index}>
              <button
                type="button"
                onMouseDown={keep} onClick={() => { suggest.command({ id: m.id, label: m.label }); }}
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

/** Menu du clic droit dans un tableau (position du pointeur). */
function TableMenu({ editor, at, onClose }: { editor: Editor; at: { x: number; y: number }; onClose: () => void }) {
  const ref = useRef<HTMLUListElement>(null);
  useEffect(() => {
    const onDown = (e: PointerEvent) => { if (!ref.current?.contains(e.target as Node)) onClose(); };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    document.addEventListener("pointerdown", onDown, true);
    document.addEventListener("keydown", onKey);
    window.addEventListener("scroll", onClose, true);
    return () => {
      document.removeEventListener("pointerdown", onDown, true);
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("scroll", onClose, true);
    };
  }, [onClose]);
  const items: [string, () => boolean, string?][] = [
    ["Insérer une ligne au-dessus", () => editor.chain().focus().addRowBefore().run()],
    ["Insérer une ligne en dessous", () => editor.chain().focus().addRowAfter().run(), "Ctrl+Alt+="],
    ["Insérer une colonne à gauche", () => editor.chain().focus().addColumnBefore().run()],
    ["Insérer une colonne à droite", () => editor.chain().focus().addColumnAfter().run()],
    ["Supprimer la ligne", () => editor.chain().focus().deleteRow().run(), "Ctrl+Alt+-"],
    ["Supprimer la colonne", () => editor.chain().focus().deleteColumn().run()],
    ["Supprimer le tableau", () => editor.chain().focus().deleteTable().run()],
  ];
  const w = 300;
  const left = Math.min(at.x, window.innerWidth - w - 8);
  const top = Math.min(at.y, window.innerHeight - items.length * 36 - 16);
  return (
    <ul ref={ref} role="menu" aria-label="Tableau" style={{ position: "fixed", left, top, width: w }} className="z-50 rounded-lg border border-line bg-white py-1 text-sm shadow-xl">
      {items.map(([label, run, kbd], i) => (
        <li key={label} role="none" className={i === 4 ? "mt-1 border-t border-line pt-1" : ""}>
          <button type="button" role="menuitem" className={`flex w-full items-center px-3 py-1.5 text-left hover:bg-paper ${i === 6 ? "text-red-700" : ""}`} onMouseDown={keep} onClick={() => { run(); onClose(); }}>
            <span className="flex-1">{label}</span>
            {kbd && <kbd className="ml-3 shrink-0 font-sans text-xs text-muted">{kbd}</kbd>}
          </button>
        </li>
      ))}
    </ul>
  );
}

/** Choix des dimensions d'un tableau (lignes × colonnes), comme dans Teams. */
function TableGrid({ onPick }: { onPick: (rows: number, cols: number) => void }) {
  const [hover, setHover] = useState<[number, number]>([0, 0]);
  const N = 8;
  return (
    <div className="w-[196px]">
      <div className="grid grid-cols-8 gap-1" onMouseLeave={() => setHover([0, 0])}>
        {Array.from({ length: N * N }, (_, i) => {
          const r = Math.floor(i / N) + 1;
          const c = (i % N) + 1;
          const on = r <= hover[0] && c <= hover[1];
          return (
            <button
              key={i}
              type="button"
              aria-label={`${r} × ${c}`}
              className={`h-5 w-5 rounded-sm border ${on ? "border-navy bg-navy-50" : "border-line"}`}
              onMouseEnter={() => setHover([r, c])}
              onFocus={() => setHover([r, c])}
              onMouseDown={keep} onClick={() => { onPick(r, c); }}
            />
          );
        })}
      </div>
      <p className="mt-1.5 text-center text-xs text-muted">{hover[0] ? `${hover[0]} ligne${hover[0] > 1 ? "s" : ""} × ${hover[1]} colonne${hover[1] > 1 ? "s" : ""}` : "Insérer un tableau"}</p>
    </div>
  );
}

/** Le bouton ne prend pas le curseur (la sélection reste dans le texte) ; l'action part au clic, donc aussi au clavier. */
const keep = (e: React.MouseEvent) => e.preventDefault();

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
      <button type="button" title={label} aria-label={label} aria-expanded={open} className={btn} onMouseDown={keep} onClick={() => { setOpen(!open); }}>
        <Icon size={18} strokeWidth={1.75} aria-hidden />
      </button>
      {/* Ouvert au-dessus : la zone de saisie est en bas de l'écran. */}
      {open && <div className="absolute bottom-full left-0 z-40 mb-1 rounded-lg border border-line bg-white p-2 shadow-xl">{children(() => setOpen(false))}</div>}
    </div>
  );
}

function Swatches({ colors, onPick, onClear, clearLabel }: { colors: readonly { name: string; value: string }[]; onPick: (v: string) => void; onClear: () => void; clearLabel: string }) {
  return (
    <div className="w-44">
      <div className="grid grid-cols-6 gap-1.5">
        {colors.map((c) => (
          <button key={c.value} type="button" title={c.name} aria-label={c.name} className="h-6 w-6 rounded border border-line hover:scale-110" style={{ background: c.value }} onMouseDown={keep} onClick={() => { onPick(c.value); }} />
        ))}
      </div>
      <button type="button" className="mt-2 w-full rounded px-2 py-1 text-left text-xs hover:bg-paper" onMouseDown={keep} onClick={() => { onClear(); }}>{clearLabel}</button>
    </div>
  );
}

/** Barre de mise en forme, dans l'ordre de Teams. */
function Toolbar({ editor, extra }: { editor: Editor; extra?: React.ReactNode }) {
  const active = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      ...Object.fromEntries(GROUPS.flat().map((f) => [f.key, e.isActive(f.key)])),
      blockquote: e.isActive("blockquote"),
      link: e.isActive("link"),
      code: e.isActive("code") || e.isActive("codeBlock"),
    }) as Record<string, boolean>,
  });
  const press = (fn: () => void) => () => fn();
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
            <button key={f.key} type="button" title={f.label} aria-label={f.label} aria-pressed={!!active?.[f.key]} className={btn} onMouseDown={keep} onClick={press(() => f.run(editor))}>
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
                <button type="button" className="w-full rounded px-2 py-1 text-left hover:bg-paper" style={{ fontSize: f.value ?? undefined }} onMouseDown={keep} onClick={press(() => { if (f.value) editor.chain().focus().setFontSize(f.value).run(); else editor.chain().focus().unsetFontSize().run(); close(); })}>
                  {f.name}
                </button>
              </li>
            ))}
          </ul>
        )}
      </Drop>
      <Sep />
      <button type="button" title="Citation" aria-label="Citation" aria-pressed={!!active?.blockquote} className={btn} onMouseDown={keep} onClick={press(() => editor.chain().focus().toggleBlockquote().run())}>
        <Quote size={18} strokeWidth={1.75} aria-hidden />
      </button>
      <button type="button" title="Insérer un lien" aria-label="Insérer un lien" aria-pressed={!!active?.link} className={btn} onMouseDown={keep} onClick={press(link)}>
        <Link2 size={18} strokeWidth={1.75} aria-hidden />
      </button>
      <button type="button" title="Code" aria-label="Code" aria-pressed={!!active?.code} className={btn} onMouseDown={keep} onClick={press(() => (editor.state.selection.empty ? editor.chain().focus().toggleCodeBlock().run() : editor.chain().focus().toggleCode().run()))}>
        <SquareCode size={18} strokeWidth={1.75} aria-hidden />
      </button>
      <Drop label="Insérer un tableau" icon={TableIcon}>
        {(close) => <TableGrid onPick={(r, c) => { editor.chain().focus().insertTable({ rows: r, cols: c, withHeaderRow: r > 1 }).run(); close(); }} />}
      </Drop>
      {extra && (
        <>
          <Sep />
          {extra}
        </>
      )}
      <Drop label="Plus d'options" icon={Ellipsis}>
        {(close) => {
          const opt = (label: string, Icon: LucideIcon, run: () => void, kbd?: string) => (
            <li key={label}>
              <button type="button" className="flex w-full items-center gap-2 rounded px-2 py-1.5 hover:bg-paper" onMouseDown={keep} onClick={press(() => { run(); close(); })}>
                <Icon size={16} aria-hidden />
                <span className="flex-1 text-left">{label}</span>
                {kbd && <kbd className="font-sans text-xs text-muted">{kbd}</kbd>}
              </button>
            </li>
          );
          const c = () => editor.chain().focus();
          return (
            <ul className="w-64 text-sm">
              {opt("Paragraphe", Pilcrow, () => c().setParagraph().run())}
              {opt("Titre 1", Heading1, () => c().toggleHeading({ level: 1 }).run())}
              {opt("Titre 2", Heading2, () => c().toggleHeading({ level: 2 }).run())}
              {opt("Titre 3", Heading3, () => c().toggleHeading({ level: 3 }).run())}
              {opt("Bloc de code", SquareCode, () => c().toggleCodeBlock().run(), "Ctrl+Alt+Maj+C")}
              {opt("Effacer toutes les mises en forme", RemoveFormatting, () => c().unsetAllMarks().clearNodes().run())}
              {opt("Diminuer le retrait", IndentDecrease, () => c().liftListItem("listItem").run(), "Maj+Tab")}
              {opt("Augmenter le retrait", IndentIncrease, () => c().sinkListItem("listItem").run(), "Tab")}
              {opt("Insérer une règle horizontale", Minus, () => c().setHorizontalRule().run())}
              {opt("Tableau (3 × 3)", TableIcon, () => c().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run())}
              {opt("Exposant", SupIcon, () => c().toggleSuperscript().run(), "Ctrl+Maj+=")}
              {opt("Indice", SubIcon, () => c().toggleSubscript().run(), "Ctrl+=")}
            </ul>
          );
        }}
      </Drop>
      <button type="button" title="Ignorer le brouillon" aria-label="Ignorer le brouillon" className={`${btn} ml-auto`} onMouseDown={keep} onClick={press(() => editor.chain().clearContent(true).focus().run())}>
        <Trash2 size={18} strokeWidth={1.75} aria-hidden />
      </button>
    </div>
  );
}
