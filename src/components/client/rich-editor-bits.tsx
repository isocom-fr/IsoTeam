"use client";

/*
 * Parties légères de l'éditeur (types, boutons, assemblage du HTML), sans TipTap :
 * on peut les importer sans charger l'éditeur, qui n'est téléchargé qu'à l'ouverture d'une modification.
 */

/** Élément proposé après « @ » : une personne, @canal / @équipe ou un groupe de l'administrateur. */
export type MentionItem = { id: string; label: string; hint?: string; color?: string };

export type RichEditorHandle = {
  insertText: (text: string) => void;
  /** Insère un bloc HTML (citation) au début du message. */
  insertQuote: (html: string) => void;
  clear: () => void;
  focus: () => void;
  getHTML: () => string;
  isEmpty: () => boolean;
  /** Remplace tout le contenu (modification d'un message planifié). */
  setContent: (html: string) => void;
};

/** Bouton « Mise en forme » (affiche ou masque la barre), comme dans Teams. */
export function FormatToggle({ on, onToggle }: { on: boolean; onToggle: () => void }) {
  return (
    <button type="button" onClick={onToggle} aria-pressed={on} aria-label="Mise en forme" title="Mise en forme" className="rounded p-1.5 text-muted hover:bg-black/5 hover:text-text aria-pressed:bg-navy-50 aria-pressed:text-navy">
      {/* Icône de Teams : petit « A » en haut à gauche et crayon en diagonale. */}
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M3 12 6.5 3 10 12" />
        <path d="M4.3 8.8h4.4" />
        <path d="M17.6 7.6a1.9 1.9 0 0 1 2.7 2.7L11 19.6l-3.6.9.9-3.6Z" />
      </svg>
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
