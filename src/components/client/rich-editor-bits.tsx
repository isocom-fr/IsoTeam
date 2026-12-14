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
};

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
