"use client";

import { useEffect, useRef, useState } from "react";
import { CircleAlert, Paperclip, Plus, SendHorizontal } from "lucide-react";
import { EmojiButton, GifButton, type Gif } from "@/components/client/expression-picker";
import { FormatToggle } from "@/components/client/rich-editor-bits";

const iconBtn = "rounded p-1.5 text-muted hover:bg-black/5 hover:text-text aria-expanded:bg-navy-50 aria-expanded:text-navy";

/** Menu « + » de la zone de saisie, comme dans Teams (options de livraison). */
function PlusMenu({ important, onImportant }: { important: boolean; onImportant: () => void }) {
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
      <button type="button" className={iconBtn} aria-label="Actions et applications" title="Actions et applications" aria-expanded={open} onClick={() => setOpen(!open)}>
        <Plus size={20} strokeWidth={1.75} aria-hidden />
      </button>
      {open && (
        <ul role="menu" className="absolute bottom-full right-0 z-40 mb-2 w-72 overflow-hidden rounded-lg border border-line bg-white py-1 text-sm shadow-xl">
          <li role="none">
            <button type="button" role="menuitemcheckbox" aria-checked={important} onClick={() => { onImportant(); setOpen(false); }} className="flex w-full items-center gap-3 px-3 py-2.5 text-left hover:bg-paper">
              <CircleAlert size={18} strokeWidth={1.75} className={important ? "text-red-700" : "text-muted"} aria-hidden />
              <span className="flex-1">{important ? "Retirer « Important »" : "Définir comme important"}</span>
            </button>
          </li>
        </ul>
      )}
    </div>
  );
}

/** Boutons de la zone de saisie, dans l'ordre de Teams : mise en forme, émojis, pièce jointe, GIF, « + », envoyer. */
export function ComposerActions({
  format,
  onFormat,
  onEmoji,
  onGif,
  onAttach,
  important,
  onImportant,
  onSend,
  canSend,
  pending = false,
}: {
  format: boolean;
  onFormat: () => void;
  onEmoji: (e: string) => void;
  onGif: (g: Gif) => void;
  onAttach?: () => void;
  important?: boolean;
  onImportant?: () => void;
  onSend: () => void;
  canSend: boolean;
  pending?: boolean;
}) {
  return (
    <div className="flex shrink-0 items-center justify-end gap-0.5 px-1.5 pb-1.5">
      <FormatToggle on={format} onToggle={onFormat} />
      <EmojiButton onPick={onEmoji} />
      {onAttach && (
        <button type="button" onClick={onAttach} className={iconBtn} aria-label="Joindre des fichiers" title="Joindre des fichiers">
          <Paperclip size={18} strokeWidth={1.75} aria-hidden />
        </button>
      )}
      <GifButton onPick={onGif} />
      {onImportant && <PlusMenu important={!!important} onImportant={onImportant} />}
      <span className="mx-1 h-5 w-px bg-line" aria-hidden />
      <button type="button" onClick={onSend} disabled={!canSend} className="rounded p-1.5 text-navy hover:bg-navy-50 disabled:text-muted/60 disabled:hover:bg-transparent" aria-label="Envoyer" title="Envoyer">
        {pending ? <span className="block h-5 w-5 animate-spin rounded-full border-2 border-navy border-t-transparent" /> : <SendHorizontal size={20} strokeWidth={1.75} aria-hidden />}
      </button>
    </div>
  );
}
