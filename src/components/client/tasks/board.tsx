"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { DragDropContext, Draggable, Droppable, type DropResult, type ResponderProvided } from "@hello-pangea/dnd";
import { archiveListCards, createCard, createList, deleteList, listContents, moveCard, moveList, updateList } from "@/lib/task-actions";
import { StopwatchBadge } from "@/components/client/tasks/stopwatch";
import { labelColor, labelText, LABEL_COLORS } from "@/lib/task-colors";
import { Avatar } from "@/components/ui";
import { Popover, useAction, useServerField, type Person } from "@/components/client/tasks/bits";
import { refreshIfOnline } from "@/components/client/misc";
import { errorText } from "@/lib/user-error";

export type DueInfo = { label: string; state: "done" | "late" | "soon" | "later" };
export type CardData = {
  id: string;
  name: string;
  due: DueInfo | null;
  labels: { id: string; name: string | null; color: string }[];
  members: Person[];
  hasDescription: boolean;
  /** Avancement des checklists */
  checklist: { done: number; total: number } | null;
  comments: number;
  attachments: number;
  /** Image de couverture */
  cover: string | null;
  /** Chronomètre (secondes cumulées, démarrage en cours) */
  stopwatch: { total: number; startedAt: string | null } | null;
  /** Champs personnalisés affichés sur la tuile */
  fields: { name: string; value: string }[];
  /** Vue liste : échéance exacte et tous les champs */
  dueAt?: string | null;
  allFields?: Record<string, string>;
};
export type ListData = { id: string; name: string; color: string | null; cards: CardData[] };

const DUE_STYLE: Record<DueInfo["state"], string> = {
  done: "bg-green-100 text-green-800",
  late: "bg-red-100 text-red-800",
  soon: "bg-amber-100 text-amber-900",
  later: "bg-black/5 text-text/80",
};

export function DueBadge({ due }: { due: DueInfo }) {
  return (
    <span className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11.5px] ${DUE_STYLE[due.state]}`} title={due.state === "late" ? "En retard" : due.state === "done" ? "Terminée" : "Échéance"}>
      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></svg>
      {due.label}
    </span>
  );
}

export function LabelChip({ name, color }: { name: string | null; color: string }) {
  return (
    <span className="inline-block max-w-full truncate rounded px-1.5 py-0.5 text-[11px] font-semibold leading-tight" style={{ background: labelColor(color), color: labelText(color) }}>
      {name || "    "}
    </span>
  );
}

export function CardTile({ card, href }: { card: CardData; href: string }) {
  return (
    <Link href={href} scroll={false} className="block overflow-hidden rounded-md bg-white p-2.5 shadow-[0_1px_2px_rgba(0,0,0,0.12)] hover:ring-2 hover:ring-navy/30" data-card={card.id}>
      {card.cover && <img src={card.cover} alt="" loading="lazy" className="-mx-2.5 -mt-2.5 mb-2 block max-h-40 w-[calc(100%+1.25rem)] max-w-none object-cover" />}
      {card.labels.length > 0 && (
        <span className="mb-1.5 flex flex-wrap gap-1">
          {card.labels.map((l) => <LabelChip key={l.id} name={l.name} color={l.color} />)}
        </span>
      )}
      <span className="block break-words text-[14px] leading-snug">{card.name}</span>
      {card.fields.length > 0 && (
        <span className="mt-1.5 flex flex-wrap gap-1">
          {card.fields.map((f) => (
            <span key={f.name} className="max-w-full truncate rounded bg-black/5 px-1.5 py-0.5 text-[11.5px] text-text/80" title={`${f.name} : ${f.value}`}>
              <span className="text-muted">{f.name} :</span> {f.value}
            </span>
          ))}
        </span>
      )}
      {(card.due || card.hasDescription || card.members.length > 0 || card.checklist || card.comments > 0 || card.attachments > 0 || card.stopwatch) && (
        <span className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1">
          {card.due && <DueBadge due={card.due} />}
          {card.stopwatch && <StopwatchBadge total={card.stopwatch.total} startedAt={card.stopwatch.startedAt} />}
          {card.hasDescription && (
            <span className="text-muted" title="Cette carte a une description" aria-label="Description">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M4 6h16M4 12h16M4 18h10" /></svg>
            </span>
          )}
          {card.checklist && (
            <span
              className={`rounded px-1.5 py-0.5 text-xs ${card.checklist.done === card.checklist.total ? "bg-green-100 text-green-800" : "text-muted"}`}
              title="Checklists"
              aria-label={`Checklists : ${card.checklist.done} sur ${card.checklist.total}`}
            >
              ☑ {card.checklist.done}/{card.checklist.total}
            </span>
          )}
          {card.comments > 0 && <span className="text-xs text-muted" aria-label={`${card.comments} commentaires`} title="Commentaires">💬 {card.comments}</span>}
          {card.attachments > 0 && <span className="text-xs text-muted" aria-label={`${card.attachments} pièces jointes`} title="Pièces jointes">📎 {card.attachments}</span>}
          <span className="ml-auto flex -space-x-1.5">
            {card.members.slice(0, 4).map((m) => <Avatar key={m.id} id={m.id} name={m.name} color={m.color} size={24} />)}
          </span>
        </span>
      )}
    </Link>
  );
}

function AddCardForm({ listId, onDone }: { listId: string; onDone: () => void }) {
  const [value, setValue] = useState("");
  const { pending, error, run } = useAction();
  const ref = useRef<HTMLTextAreaElement>(null);
  const submit = () => {
    const name = value.trim();
    if (!name || pending) return; // double Entrée : une seule carte
    run(async () => {
      await createCard(listId, name);
      setValue("");
      ref.current?.focus();
    });
  };
  return (
    <form
      className="mb-2 space-y-1.5"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <label className="sr-only" htmlFor={`new-card-${listId}`}>Titre de la carte</label>
      <textarea
        id={`new-card-${listId}`}
        ref={ref}
        autoFocus
        rows={2}
        value={value}
        maxLength={500}
        onChange={(e) => setValue(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey) {
            e.preventDefault();
            submit();
          }
          if (e.key === "Escape") onDone();
        }}
        placeholder="Titre de la carte…"
        className="w-full resize-none rounded-md border-0 bg-white p-2 text-sm shadow-[0_1px_2px_rgba(0,0,0,0.12)] outline-none ring-2 ring-navy/40"
      />
      <div className="flex items-center gap-2">
        <button type="submit" disabled={pending || !value.trim()} className="btn btn-primary py-1 text-sm">
          Ajouter
        </button>
        <button type="button" onClick={onDone} className="rounded px-2 py-1 text-sm text-muted hover:bg-black/5" aria-label="Fermer">
          ×
        </button>
      </div>
      {error && <p role="alert" className="text-xs text-red-700">{error}</p>}
    </form>
  );
}

function ListHeader({ list, canEdit, onAdd }: { list: ListData; canEdit: boolean; onAdd: () => void }) {
  const [editing, setEditing] = useState(false);
  const field = useServerField(list.name);
  const { pending, error, run } = useAction();
  const save = () => {
    const name = field.value.trim();
    setEditing(false);
    if (name && field.dirty) run(async () => { await updateList(list.id, { name }, field.base); field.saved(name); });
    else field.reset();
  };
  return (
    <div className="flex flex-wrap items-center gap-1.5 px-1 pb-2">
      <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: list.color ? labelColor(list.color) : "#9ca3af" }} aria-hidden="true" />
      {editing ? (
        <input
          autoFocus
          aria-label="Nom de la liste"
          value={field.value}
          maxLength={120}
          onChange={(e) => field.set(e.target.value)}
          onBlur={save}
          onKeyDown={(e) => {
            if (e.key === "Enter") save();
            if (e.key === "Escape") {
              field.reset();
              setEditing(false);
            }
          }}
          className="min-w-0 flex-1 rounded border border-navy/40 px-1 py-0.5 text-sm font-semibold"
        />
      ) : (
        <h2
          className={`min-w-0 max-w-[60%] truncate text-[14px] font-semibold ${canEdit ? "cursor-text" : ""}`}
          onClick={() => canEdit && setEditing(true)}
          title={canEdit ? "Cliquer pour renommer" : undefined}
        >
          {list.name}
        </h2>
      )}
      <span className="shrink-0 text-xs text-muted" aria-label={`${list.cards.length} cartes`}>{list.cards.length}</span>
      {canEdit && (
        <span className="ml-auto flex shrink-0 items-center">
          <button type="button" onClick={onAdd} className="flex items-center gap-1 rounded px-1.5 py-1 text-[13px] text-muted hover:bg-black/5 hover:text-navy" aria-label={`Ajouter une carte dans ${list.name}`} title="Ajouter une carte en haut de la liste">
            <span className="text-base leading-none">+</span>
            <span className="hidden xl:inline">Ajouter</span>
          </button>
          <Popover
            label={`Options de la liste ${list.name}`}
            align="right"
            className="w-60"
            buttonClassName="rounded p-1 text-muted hover:bg-black/5 hover:text-text"
            button={<svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="1.8" /><circle cx="12" cy="12" r="1.8" /><circle cx="19" cy="12" r="1.8" /></svg>}
          >
            {(close) => (
              <div className="space-y-2">
                <button type="button" className="block w-full rounded px-2 py-1.5 text-left hover:bg-paper" onClick={() => { close(); setEditing(true); }}>Renommer</button>
                <p className="px-2 text-xs text-muted">Couleur</p>
                <div className="grid grid-cols-8 gap-1 px-2">
                  {Object.keys(LABEL_COLORS).slice(0, 24).map((c) => (
                    <button
                      key={c}
                      type="button"
                      aria-label={`Couleur ${c}`}
                      aria-pressed={list.color === c}
                      disabled={pending}
                      onClick={() => { close(); run(() => updateList(list.id, { color: c })); }}
                      className={`h-5 w-5 rounded ${list.color === c ? "ring-2 ring-navy ring-offset-1" : ""}`}
                      style={{ background: labelColor(c) }}
                    />
                  ))}
                </div>
                {list.cards.length > 0 && (
                  <button
                    type="button"
                    className="block w-full rounded px-2 py-1.5 text-left hover:bg-paper"
                    onClick={() => {
                      close();
                      // Nombre réel, cartes masquées par un filtre comprises (audit du 28/12/2026).
                      run(async () => {
                        const { active } = await listContents(list.id);
                        if (confirm(`Archiver les ${active} carte(s) de « ${list.name} »${active !== list.cards.length ? `, y compris ${active - list.cards.length} masquée(s) par le filtre` : ""} ? Elles restent consultables dans les archives du tableau.`)) await archiveListCards(list.id);
                      });
                    }}
                  >
                    Archiver toutes les cartes
                  </button>
                )}
                <button
                  type="button"
                  className="block w-full rounded px-2 py-1.5 text-left text-red-700 hover:bg-red-50"
                  onClick={() => {
                    close();
                    if (confirm(`Supprimer la liste « ${list.name} » ? Seule une liste vide peut être supprimée.`)) run(() => deleteList(list.id));
                  }}
                >
                  Supprimer la liste
                </button>
              </div>
            )}
          </Popover>
        </span>
      )}
      {error && <p role="alert" className="w-full rounded bg-red-50 px-2 py-1 text-xs text-red-700">{error}</p>}
    </div>
  );
}

function AddList({ boardId }: { boardId: string }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const { pending, error, run } = useAction();
  if (!open)
    return (
      <button type="button" onClick={() => setOpen(true)} className="w-[85vw] shrink-0 snap-center self-start rounded-xl bg-white/25 px-3 py-2.5 text-left text-sm font-medium text-white hover:bg-white/35 sm:w-[272px]">
        + Ajouter une liste
      </button>
    );
  return (
    <form
      className="w-[85vw] shrink-0 snap-center self-start space-y-2 rounded-xl bg-[#f1f2f4] p-2 sm:w-[272px]"
      onSubmit={(e) => {
        e.preventDefault();
        if (!name.trim() || pending) return;
        run(async () => { await createList(boardId, name); setName(""); });
      }}
    >
      <label className="sr-only" htmlFor="new-list">Nom de la liste</label>
      <input id="new-list" autoFocus value={name} maxLength={120} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === "Escape" && setOpen(false)} placeholder="Nom de la liste…" className="input w-full" />
      <div className="flex gap-2">
        <button type="submit" disabled={pending || !name.trim()} className="btn btn-primary py-1 text-sm">Ajouter la liste</button>
        <button type="button" onClick={() => setOpen(false)} className="rounded px-2 text-sm text-muted hover:bg-black/5" aria-label="Fermer">×</button>
      </div>
      {error && <p role="alert" className="text-xs text-red-700">{error}</p>}
    </form>
  );
}

const sig = (lists: ListData[]) => JSON.stringify(lists);

/** Tableau Kanban : listes et cartes déplaçables (souris, clavier, appui long sur mobile). */
export function Board({
  boardId,
  lists: initial,
  canEdit,
  cardPrefix,
  dragLocked = false,
}: {
  boardId: string;
  lists: ListData[];
  canEdit: boolean;
  /** Début du lien d'une carte (« /taches/b/…?…&carte= ») */
  cardPrefix: string;
  /** Filtre actif : les positions affichées ne sont pas les vraies, on ne déplace pas les cartes. */
  dragLocked?: boolean;
}) {
  const canDrag = canEdit && !dragLocked;
  const router = useRouter();
  const [lists, setLists] = useState(initial);
  const [seen, setSeen] = useState(() => sig(initial));
  const [adding, setAdding] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Données serveur renouvelées (router.refresh, autre onglet) : on repart d'elles.
  // Pendant un glissement, rien ne bouge (audit du 28/12/2026) : retirer ou ajouter une carte faisait planter le tableau.
  const [dragging, setDragging] = useState(false);
  const s = sig(initial);
  if (s !== seen && !dragging) {
    setSeen(s);
    setLists(initial);
  }

  const persist = (fn: () => Promise<unknown>) => {
    setError(null);
    fn().catch((e) => {
      setLists(initial);
      setError(errorText(e, "Déplacement impossible. Vérifiez la connexion."));
      void refreshIfOnline(router);
    });
  };

  /** Annonces aux lecteurs d'écran, en français (la bibliothèque parle anglais et lit ses identifiants internes). */
  const place = (type: string, to: { droppableId: string; index: number } | null | undefined) =>
    !to ? "Hors d’une liste." : type === "LIST" ? `Position ${to.index + 1} sur ${lists.length}.` : `Liste ${lists.find((l) => l.id === to.droppableId)?.name ?? ""}, position ${to.index + 1}.`;
  const nameOf = (type: string, id: string) => (type === "LIST" ? `Liste ${lists.find((l) => l.id === id)?.name ?? ""}` : `Carte ${lists.flatMap((l) => l.cards).find((c) => c.id === id)?.name ?? ""}`);

  const onDragEnd = (r: DropResult, provided: ResponderProvided) => {
    delete document.body.dataset.dragging;
    setDragging(false);
    const { source, destination, draggableId, type } = r;
    provided.announce(r.reason === "CANCEL" || !destination ? "Déplacement annulé." : `${nameOf(type, draggableId)} déposée. ${place(type, destination)}`);
    if (!destination) return;
    if (source.droppableId === destination.droppableId && source.index === destination.index) return;
    if (type === "LIST") {
      const next = [...lists];
      const [moved] = next.splice(source.index, 1);
      next.splice(destination.index, 0, moved);
      setLists(next);
      persist(() => moveList(draggableId, destination.index));
      return;
    }
    const next = lists.map((l) => ({ ...l, cards: [...l.cards] }));
    // Carte retrouvée par son identifiant, pas par sa position.
    const from = next.find((l) => l.cards.some((c) => c.id === draggableId));
    const to = next.find((l) => l.id === destination.droppableId);
    if (!from || !to) return;
    const [card] = from.cards.splice(from.cards.findIndex((c) => c.id === draggableId), 1);
    to.cards.splice(destination.index, 0, card);
    setLists(next);
    persist(() => moveCard(draggableId, to.id, destination.index));
  };

  return (
    <DragDropContext
      dragHandleUsageInstructions="Appuyez sur Espace pour prendre l’élément, déplacez-le avec les flèches, Espace pour le déposer, Échap pour annuler."
      onBeforeCapture={() => { document.body.dataset.dragging = "1"; setDragging(true); }}
      onDragStart={(s, provided) => provided.announce(`${nameOf(s.type, s.draggableId)} prise. ${place(s.type, s.source)}`)}
      onDragUpdate={(u, provided) => provided.announce(place(u.type, u.destination))}
      onDragEnd={onDragEnd}
    >
      {error && (
        <p role="alert" className="mx-3 mt-2 rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">
          {error}
        </p>
      )}
      <Droppable droppableId="board" type="LIST" direction="horizontal" isDropDisabled={!canDrag}>
        {(drop) => (
          <div
            ref={drop.innerRef}
            {...drop.droppableProps}
            data-board
            // Le tableau entier défile, dans les deux sens (audit du 28/12/2026) : avec un défilement propre à chaque liste,
            // une carte glissée vers une liste hors de l'écran se posait dans la mauvaise. Accrochage coupé pendant le geste.
            className={`scrollbar-thin flex min-h-0 flex-1 items-start gap-3 overflow-auto p-3 sm:snap-none sm:p-4 ${dragging ? "snap-none" : "snap-x snap-mandatory"}`}
          >
            {lists.map((list, i) => (
              <Draggable key={list.id} draggableId={list.id} index={i} isDragDisabled={!canDrag}>
                {(drag) => (
                  <section
                    ref={drag.innerRef}
                    {...drag.draggableProps}
                    aria-label={`Liste ${list.name}`}
                    data-list={list.id}
                    className="flex w-[85vw] shrink-0 snap-center flex-col rounded-xl bg-[#f1f2f4] p-2 shadow-sm sm:w-[272px]"
                  >
                    {/* En-tête toujours visible quand on descend dans une longue liste. */}
                    <div {...drag.dragHandleProps} aria-label={`Déplacer la liste ${list.name}`} className="sticky top-0 z-10 -mx-2 -mt-2 rounded-t-xl bg-[#f1f2f4] px-2 pt-2">
                      <ListHeader list={list} canEdit={canEdit} onAdd={() => setAdding(list.id)} />
                    </div>
                    {adding === list.id && <AddCardForm listId={list.id} onDone={() => setAdding(null)} />}
                    <Droppable droppableId={list.id} type="CARD" isDropDisabled={!canDrag}>
                      {(dropCards, snap) => (
                        <div
                          ref={dropCards.innerRef}
                          {...dropCards.droppableProps}
                          className={`min-h-[24px] flex-1 space-y-2 rounded-md pb-1 ${snap.isDraggingOver ? "bg-navy/5" : ""}`}
                        >
                          {list.cards.map((card, j) => (
                            <Draggable key={card.id} draggableId={card.id} index={j} isDragDisabled={!canDrag}>
                              {(d) => (
                                <div ref={d.innerRef} {...d.draggableProps} {...d.dragHandleProps}>
                                  <CardTile card={card} href={cardPrefix + card.id} />
                                </div>
                              )}
                            </Draggable>
                          ))}
                          {dropCards.placeholder}
                        </div>
                      )}
                    </Droppable>
                  </section>
                )}
              </Draggable>
            ))}
            {drop.placeholder}
            {canEdit && <AddList boardId={boardId} />}
          </div>
        )}
      </Droppable>
    </DragDropContext>
  );
}
