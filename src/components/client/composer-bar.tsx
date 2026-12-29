"use client";

import { useEffect, useRef, useState } from "react";
import { BarChart3, CircleAlert, ListChecks, Share2 } from "lucide-react";
import { FlAttach, FlPlus, FlSend } from "@/components/fluent-icons";
import { ScheduleIcon, ScheduleDialog } from "@/components/client/schedule";
import { ExpressionButton, type Gif } from "@/components/client/expression-picker";
import { FormatToggle } from "@/components/client/rich-editor-bits";
import { usePrefs } from "@/components/client/prefs";

const iconBtn = "rounded p-1.5 text-muted hover:bg-black/5 hover:text-text aria-expanded:bg-navy-50 aria-expanded:text-navy";

/** Menu « + » de la zone de saisie, comme dans Teams (options de livraison). */
function PlusMenu({ important, onImportant, onSchedule, ack = false, onAck, onPoll, onCross, crossCount = 0, align = "right", size = 16 }: { important: boolean; onImportant?: () => void; onSchedule?: (at: Date) => void; ack?: boolean; onAck?: () => void; onPoll?: () => void; onCross?: () => void; crossCount?: number; align?: "left" | "right"; size?: number }) {
  const [open, setOpen] = useState(false);
  const [scheduling, setScheduling] = useState(false);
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
        <FlPlus size={size} />
      </button>
      {scheduling && onSchedule && <ScheduleDialog onPick={(at) => { setScheduling(false); onSchedule(at); }} onClose={() => setScheduling(false)} />}
      {open && (
        <ul role="menu" className={`absolute bottom-full ${align === "left" ? "left-0" : "right-0"} z-40 mb-2 w-72 overflow-hidden rounded-lg border border-line bg-white py-1 text-sm shadow-xl`}>
          {onSchedule && (
            <li role="none">
              <button type="button" role="menuitem" onClick={() => { setOpen(false); setScheduling(true); }} className="flex w-full items-center gap-3 px-3 py-2.5 text-left hover:bg-paper">
                <ScheduleIcon size={18} className="text-navy" />
                <span className="flex-1">Planifier un message</span>
              </button>
            </li>
          )}
          {onCross && (
            <li role="none">
              <button type="button" role="menuitem" onClick={() => { setOpen(false); onCross(); }} className="flex w-full items-center gap-3 px-3 py-2.5 text-left hover:bg-paper">
                <Share2 size={18} strokeWidth={1.75} className={crossCount ? "text-navy" : "text-muted"} aria-hidden />
                <span className="flex-1">{crossCount ? `Publier dans plusieurs canaux (${crossCount + 1})` : "Publier dans plusieurs canaux"}</span>
              </button>
            </li>
          )}
          {onImportant && <li role="none">
            <button type="button" role="menuitemcheckbox" aria-checked={important} onClick={() => { onImportant(); setOpen(false); }} className="flex w-full items-center gap-3 px-3 py-2.5 text-left hover:bg-paper">
              <CircleAlert size={18} strokeWidth={1.75} className={important ? "text-red-700" : "text-muted"} aria-hidden />
              <span className="flex-1">{important ? "Retirer « Important »" : "Définir les options de livraison : Important"}</span>
            </button>
          </li>}
          {onPoll && <li role="none">
            <button type="button" role="menuitem" onClick={() => { setOpen(false); onPoll(); }} className="flex w-full items-center gap-3 px-3 py-2.5 text-left hover:bg-paper">
              <BarChart3 size={18} strokeWidth={1.75} className="text-navy" aria-hidden />
              <span className="flex-1">Créer un sondage</span>
            </button>
          </li>}
          {onAck && <li role="none">
            <button type="button" role="menuitemcheckbox" aria-checked={ack} onClick={() => { onAck(); setOpen(false); }} className="flex w-full items-center gap-3 px-3 py-2.5 text-left hover:bg-paper">
              <ListChecks size={18} strokeWidth={1.75} className={ack ? "text-navy" : "text-muted"} aria-hidden />
              <span className="flex-1">{ack ? "Ne plus demander de confirmation" : "Demander une confirmation de lecture"}</span>
            </button>
          </li>}
        </ul>
      )}
    </div>
  );
}

/** Boutons de la zone de saisie, dans l'ordre de Teams : mise en forme, « Émojis, GIF », pièce jointe, « + », envoyer. */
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
  onSchedule,
  scheduled = false,
  ack,
  onAck,
  onPoll,
  onCross,
  crossCount,
  variant = "chat",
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
  /** « Planifier un message » dans le menu « + » */
  onSchedule?: (at: Date) => void;
  /** Un envoi planifié est choisi : le bouton d'envoi planifie. */
  scheduled?: boolean;
  /** Publications de canal : « À lire et confirmer » (bouton J'ai lu pour chaque destinataire) */
  ack?: boolean;
  onAck?: () => void;
  /** « Créer un sondage » dans le menu « + » */
  onPoll?: () => void;
  /** Nouvelle publication : « Publier dans plusieurs canaux » dans le menu « + » */
  onCross?: () => void;
  crossCount?: number;
  /**
   * « post » : pied de la carte « Nouvelle publication », comme dans Teams (lot F) : émojis, trombone et « + » à gauche,
   * bouton plein « Publication » à droite ; la barre de mise en forme est toujours affichée, sans bouton pour la masquer.
   */
  variant?: "chat" | "post";
}) {
  const plus = (onImportant || onSchedule || onAck || onPoll || onCross) && (
    <PlusMenu important={!!important} onImportant={onImportant} onSchedule={onSchedule} ack={ack} onAck={onAck} onPoll={onPoll} onCross={onCross} crossCount={crossCount} align={variant === "post" ? "left" : "right"} size={variant === "post" ? 20 : 18} />
  );
  if (variant === "post")
    return (
      <div className="flex items-center gap-1 px-3 pb-3 pt-1">
        <ExpressionButton onEmoji={onEmoji} onGif={onGif} align="left" iconSize={20} />
        {onAttach && (
          <button type="button" onClick={onAttach} className={iconBtn} aria-label="Joindre des fichiers" title="Joindre des fichiers">
            <FlAttach size={20} />
          </button>
        )}
        {plus}
        <button type="button" onClick={onSend} disabled={!canSend} className="btn btn-primary ml-auto h-8 min-w-[6.5rem] rounded px-3 text-[14px]">
          {pending ? <span className="block h-4 w-4 animate-spin rounded-full border-2 border-white border-t-transparent" aria-label="Envoi en cours" /> : scheduled ? <><ScheduleIcon size={16} /> Planifier</> : "Publication"}
        </button>
      </div>
    );
  return (
    <div className="flex shrink-0 items-center justify-end gap-0.5 px-1.5 pb-1.5">
      <FormatToggle on={format} onToggle={onFormat} />
      <ExpressionButton onEmoji={onEmoji} onGif={onGif} iconSize={18} />
      {onAttach && (
        <button type="button" onClick={onAttach} className={iconBtn} aria-label="Joindre des fichiers" title="Joindre des fichiers">
          <FlAttach size={18} />
        </button>
      )}
      {plus}
      <span className="mx-1 h-5 w-px bg-line" aria-hidden />
      <button type="button" onClick={onSend} disabled={!canSend} className="rounded p-1.5 text-navy hover:bg-navy-50 disabled:text-muted/60 disabled:hover:bg-transparent" aria-label={scheduled ? "Planifier l’envoi" : "Envoyer"} title={scheduled ? "Planifier l’envoi" : "Envoyer"}>
        {pending ? <span className="block h-5 w-5 animate-spin rounded-full border-2 border-navy border-t-transparent" /> : scheduled ? <ScheduleIcon size={18} /> : <FlSend size={20} />}
      </button>
    </div>
  );
}

const pad = (n: number) => String(n).padStart(2, "0");
/** Nom lisible pour une image collée sans nom : capture-AAAA-MM-JJ-HHhMM.png */
function pastedName(f: File, i: number) {
  const d = new Date();
  const ext = (f.type.split("/")[1] || "png").replace("jpeg", "jpg").replace(/[^a-z0-9]/gi, "");
  const stamp = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}-${pad(d.getHours())}h${pad(d.getMinutes())}`;
  return `capture-${stamp}${i ? `-${i + 1}` : ""}.${ext}`;
}

/**
 * Coller (Ctrl+V) une image ou glisser-déposer des fichiers sur la zone de saisie :
 * ils rejoignent les pièces jointes en attente, comme avec le trombone. Le texte collé reste géré par l'éditeur.
 */
export function useFileDrop(add: (files: File[]) => void) {
  const [dragging, setDragging] = useState(false);
  const depth = useRef(0);
  const hasFiles = (e: React.DragEvent) => Array.from(e.dataTransfer?.types ?? []).includes("Files");
  return {
    dragging,
    handlers: {
      onPasteCapture: (e: React.ClipboardEvent) => {
        const files = Array.from(e.clipboardData?.files ?? []);
        if (files.length === 0 || e.clipboardData.getData("text/plain").trim()) return;
        e.preventDefault();
        e.stopPropagation();
        // Une capture d'écran collée s'appelle « image.png » : on lui donne un nom daté.
        add(files.map((f, i) => (!f.name || /^image\.\w+$/i.test(f.name) ? new File([f], pastedName(f, i), { type: f.type }) : f)));
      },
      onDragEnter: (e: React.DragEvent) => {
        if (!hasFiles(e)) return;
        e.preventDefault();
        depth.current += 1;
        setDragging(true);
      },
      onDragOver: (e: React.DragEvent) => {
        if (!hasFiles(e)) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = "copy";
      },
      onDragLeave: (e: React.DragEvent) => {
        if (!hasFiles(e)) return;
        depth.current = Math.max(0, depth.current - 1);
        if (depth.current === 0) setDragging(false);
      },
      onDropCapture: (e: React.DragEvent) => {
        if (!hasFiles(e)) return;
        e.preventDefault();
        e.stopPropagation();
        depth.current = 0;
        setDragging(false);
        const files = Array.from(e.dataTransfer.files ?? []);
        if (files.length) add(files);
      },
    },
  };
}

/** Aide de saisie sous la zone active (lot D3), selon le réglage « Entrée envoie le message ». */
export function ComposerHint() {
  const { enterSends } = usePrefs();
  // Place toujours réservée (audit du 28/12/2026) : son apparition décalait la barre et faisait rater le premier clic sur « Envoyer ».
  // Écran tactile : pas de raccourcis clavier, pas d'aide.
  return (
    <p className="invisible px-3 pb-1 text-right text-[11px] text-muted group-focus-within/composer:visible pointer-coarse:hidden" aria-hidden>
      {enterSends ? "Maj+Entrée commence une nouvelle ligne." : "Ctrl+Entrée envoie le message."}
    </p>
  );
}
