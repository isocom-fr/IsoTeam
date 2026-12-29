"use client";

import Link from "next/link";
import { useEffect, useOptimistic, useState } from "react";
import { useRouter } from "next/navigation";
import {
  archiveCard,
  createLabel,
  deleteCard,
  restoreCard,
  deleteLabel,
  duplicateCard,
  moveCard,
  moveCardLosses,
  toggleCardLabel,
  toggleCardMember,
  updateCard,
  updateLabel,
} from "@/lib/task-actions";
import { LABEL_COLORS, labelColor } from "@/lib/task-colors";
import { Avatar } from "@/components/ui";
import { DueBadge, LabelChip, type DueInfo } from "@/components/client/tasks/board";
import { ConflictNote, Popover, useAction, useServerField, type Person } from "@/components/client/tasks/bits";
import { loadDraft } from "@/lib/drafts";
import { parisWallTime } from "@/lib/status";
import {
  ActivityFeed,
  AddChecklistButton,
  AttachButton,
  Attachments,
  Checklists,
  SubscribeButton,
  type AttachmentData,
  type ChecklistData,
  type TimelineEntry,
} from "@/components/client/tasks/card-sections";
import { StopwatchControl } from "@/components/client/tasks/stopwatch";
import { CustomFields, type FieldData } from "@/components/client/tasks/fields";

type Label = { id: string; name: string | null; color: string };
export type CardDetail = {
  id: string;
  name: string;
  description: string | null;
  /** Valeur pour <input type="datetime-local">, en heure de Paris */
  dueLocal: string | null;
  dueCompleted: boolean;
  due: DueInfo | null;
  listId: string;
  listName: string;
  boardName: string;
  projectName: string;
  creator: string | null;
  createdAt: string;
  labels: Label[];
  members: Person[];
  subscribed: boolean;
  coverId: string | null;
  source: { href: string; label: string } | null;
  checklists: ChecklistData[];
  attachments: AttachmentData[];
  timeline: TimelineEntry[];
  stopwatch: { total: number; startedAt: string | null };
  fields: FieldData[];
  /** Carte rangée : archivée ou à la corbeille */
  shelved: "archive" | "corbeille" | null;
};
type MoveTarget = { boardId: string; boardName: string; lists: { id: string; name: string }[] };

/** Convertit « AAAA-MM-JJTHH:MM » saisi en heure de Paris en instant ISO. */
function parisLocalToIso(local: string) {
  const [d, t] = local.split("T");
  return parisWallTime(d, t).toISOString();
}

function LabelsEditor({ cardId, boardId, selected, labels }: { cardId: string; boardId: string; selected: Label[]; labels: Label[] }) {
  const { pending, error, run } = useAction();
  const [editing, setEditing] = useState<Label | "new" | null>(null);
  const [name, setName] = useState("");
  const [color, setColor] = useState("lagoon-blue");
  const [ids, setIds] = useOptimistic(new Set(selected.map((l) => l.id)));
  const toggle = (id: string, on: boolean) =>
    run(async () => {
      const next = new Set(ids);
      if (on) next.add(id);
      else next.delete(id);
      setIds(next);
      await toggleCardLabel(cardId, id, on);
    });
  const open = (l: Label | "new") => {
    setEditing(l);
    setName(l === "new" ? "" : l.name ?? "");
    setColor(l === "new" ? "lagoon-blue" : l.color);
  };
  return (
    <Popover label="Étiquettes" button={<span className="text-lg leading-none">+</span>} buttonClassName="flex h-6 w-7 items-center justify-center rounded bg-black/5 text-muted hover:bg-black/10">
      {() =>
        editing ? (
          <form
            className="space-y-2"
            onSubmit={(e) => {
              e.preventDefault();
              run(async () => {
                if (editing === "new") {
                  const id = await createLabel(boardId, name, color);
                  await toggleCardLabel(cardId, id, true);
                } else await updateLabel(editing.id, name, color);
                setEditing(null);
              });
            }}
          >
            <p className="font-semibold text-navy">{editing === "new" ? "Nouvelle étiquette" : "Modifier l’étiquette"}</p>
            <label className="label" htmlFor="label-name">Nom</label>
            <input id="label-name" autoFocus value={name} maxLength={60} onChange={(e) => setName(e.target.value)} className="input w-full" />
            <div className="grid grid-cols-8 gap-1" role="radiogroup" aria-label="Couleur">
              {Object.keys(LABEL_COLORS).map((c) => (
                <button key={c} type="button" role="radio" aria-checked={color === c} aria-label={c} onClick={() => setColor(c)} className={`h-6 w-full rounded ${color === c ? "ring-2 ring-navy ring-offset-1" : ""}`} style={{ background: labelColor(c) }} />
              ))}
            </div>
            <div className="flex gap-2">
              <button type="submit" disabled={pending} className="btn btn-primary">{editing === "new" ? "Créer" : "Enregistrer"}</button>
              <button type="button" className="btn btn-ghost" onClick={() => setEditing(null)}>Retour</button>
              {editing !== "new" && (
                <button
                  type="button"
                  className="ml-auto rounded px-2 text-sm text-red-700 hover:bg-red-50"
                  onClick={() => confirm("Supprimer cette étiquette de toutes les cartes du tableau ?") && run(async () => { await deleteLabel(editing.id); setEditing(null); })}
                >
                  Supprimer
                </button>
              )}
            </div>
            {error && <p role="alert" className="text-xs text-red-700">{error}</p>}
          </form>
        ) : (
          <div className="space-y-2">
            <p className="font-semibold text-navy">Étiquettes</p>
            <ul className="max-h-64 space-y-1 overflow-y-auto">
              {labels.length === 0 && <li className="text-xs text-muted">Aucune étiquette sur ce tableau.</li>}
              {labels.map((l) => (
                <li key={l.id} className="flex items-center gap-2">
                  <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2">
                    <input type="checkbox" className="h-4 w-4 accent-navy" checked={ids.has(l.id)} onChange={(e) => toggle(l.id, e.target.checked)} />
                    <LabelChip name={l.name} color={l.color} />
                  </label>
                  <button type="button" className="rounded px-1 text-xs text-muted hover:bg-black/5" aria-label={`Modifier l’étiquette ${l.name ?? l.color}`} onClick={() => open(l)}>✎</button>
                </li>
              ))}
            </ul>
            <button type="button" className="btn btn-ghost w-full" onClick={() => open("new")}>+ Créer une étiquette</button>
            {error && <p role="alert" className="text-xs text-red-700">{error}</p>}
          </div>
        )
      }
    </Popover>
  );
}

function MembersEditor({ cardId, selected, people }: { cardId: string; selected: Person[]; people: Person[] }) {
  const { error, run } = useAction();
  const [ids, setIds] = useOptimistic(new Set(selected.map((m) => m.id)));
  const toggle = (id: string, on: boolean) =>
    run(async () => {
      const next = new Set(ids);
      if (on) next.add(id);
      else next.delete(id);
      setIds(next);
      await toggleCardMember(cardId, id, on);
    });
  return (
    <Popover label="Membres de la carte" button={<span className="text-lg leading-none">+</span>} buttonClassName="flex h-7 w-7 items-center justify-center rounded-full bg-black/5 text-muted hover:bg-black/10">
      {() => (
        <div className="space-y-2">
          <p className="font-semibold text-navy">Membres</p>
          <ul className="max-h-64 space-y-1 overflow-y-auto">
            {people.map((p) => (
              <li key={p.id}>
                <label className="flex cursor-pointer items-center gap-2 rounded px-1 py-1 hover:bg-paper">
                  <input type="checkbox" className="h-4 w-4 accent-navy" checked={ids.has(p.id)} onChange={(e) => toggle(p.id, e.target.checked)} />
                  <Avatar id={p.id} name={p.name} color={p.color} size={22} /> <span className="truncate">{p.name}</span>
                </label>
              </li>
            ))}
          </ul>
          {error && <p role="alert" className="text-xs text-red-700">{error}</p>}
        </div>
      )}
    </Popover>
  );
}

export function CardModal({
  card,
  boardId,
  closeHref,
  canEdit: canEditBoard,
  labels,
  people,
  targets,
  me,
  manager,
  cardPrefix,
  proposals,
}: {
  cardPrefix: string;
  /** Propositions d'agent IA en attente sur la carte (lot E3 bis), rendues par le serveur */
  proposals?: React.ReactNode;
  me: Person;
  manager: boolean;
  card: CardDetail;
  boardId: string;
  closeHref: string;
  canEdit: boolean;
  labels: Label[];
  people: Person[];
  targets: MoveTarget[];
}) {
  const router = useRouter();
  const { pending, error, run } = useAction();
  // Une carte archivée ou à la corbeille se consulte ; on la restaure avant de la modifier.
  const canEdit = canEditBoard && !card.shelved;
  const name = useServerField(card.name);
  const descDraft = `carte:${card.id}:description`;
  const desc = useServerField(card.description ?? "", descDraft);
  const [editingDesc, setEditingDesc] = useState(false);
  // Brouillon retrouvé (carte fermée ou page rechargée pendant la saisie) : l'éditeur se rouvre dessus.
  useEffect(() => {
    // Lecture du stockage du navigateur après l'affichage (absent côté serveur).
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (loadDraft(descDraft)?.html) setEditingDesc(true);
  }, [descDraft]);
  const due = useServerField(card.dueLocal ?? "");
  const [done, setDone] = useOptimistic(card.dueCompleted);
  const [moveBoard, setMoveBoard] = useState(boardId);
  const [moveList, setMoveList] = useState(card.listId);
  const [copied, setCopied] = useState(false);
  // replace : le bouton Retour ne rouvre plus la carte qu'on vient de fermer.
  const close = () => router.replace(closeHref, { scroll: false });

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // Échap ferme d'abord une fenêtre ouverte dans la carte (étiquettes, membres…), puis la carte.
      if (e.key !== "Escape" || e.defaultPrevented || document.querySelectorAll("[role=dialog], [role=menu]").length > 1) return;
      router.replace(closeHref, { scroll: false });
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [router, closeHref]);

  const saveName = () => {
    const v = name.value.trim();
    if (v && name.dirty) run(async () => { await updateCard(card.id, { name: v }, { name: name.base }); name.saved(v); });
    else name.reset();
  };
  const saveDue = (v: string) =>
    run(async () => {
      await updateCard(card.id, { dueDate: v ? parisLocalToIso(v) : null }, { dueDate: due.base ? parisLocalToIso(due.base) : null });
      due.saved(v);
    });
  const target = targets.find((t) => t.boardId === moveBoard);

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/50 p-0 sm:p-6" onMouseDown={(e) => e.target === e.currentTarget && close()}>
      <div role="dialog" aria-modal="true" aria-labelledby="card-title" className="relative flex min-h-full w-full max-w-4xl flex-col bg-white shadow-2xl sm:min-h-0 sm:flex-row sm:rounded-xl">
        <Link href={closeHref} replace scroll={false} aria-label="Fermer la carte" className="absolute right-3 top-3 z-10 rounded p-1.5 text-muted hover:bg-black/5">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg>
        </Link>
        <div className="min-w-0 flex-1 p-5 sm:p-6">
          {card.shelved && (
            <div className="mb-3 mr-8 flex flex-wrap items-center gap-2 rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-900" role="status">
              {card.shelved === "archive" ? "Carte archivée : elle n’apparaît plus sur le tableau." : "Carte dans la corbeille : elle sera supprimée quand la corbeille sera vidée."}
              {canEditBoard && (
                <button type="button" disabled={pending} className="ml-auto rounded bg-white px-2 py-1 text-xs font-semibold text-navy shadow-sm hover:bg-navy-50" onClick={() => run(() => restoreCard(card.id))}>
                  Restaurer
                </button>
              )}
            </div>
          )}
          <p className="pr-8 text-sm text-muted">
            {card.projectName} › {card.boardName} › <span className="font-semibold text-text">{card.listName}</span>
          </p>
          {canEdit ? (
            <>
              <label className="sr-only" htmlFor="card-title">Titre de la carte</label>
              <textarea
                id="card-title"
                rows={1}
                value={name.value}
                maxLength={500}
                onChange={(e) => name.set(e.target.value)}
                onBlur={saveName}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    (e.target as HTMLTextAreaElement).blur();
                  }
                }}
                className="mt-1 w-full resize-none rounded border border-transparent px-1 font-display text-xl font-bold text-navy [field-sizing:content] hover:border-line focus:border-navy/40 focus:outline-none"
              />
              <ConflictNote field={name} theirs={card.name} />
            </>
          ) : (
            <h2 id="card-title" className="mt-1 font-display text-xl font-bold text-navy">{card.name}</h2>
          )}
          {proposals && <div className="mt-3">{proposals}</div>}

          <div className="mt-4 flex flex-wrap gap-x-8 gap-y-4">
            <div>
              <p className="mb-1 text-xs font-semibold uppercase tracking-wider text-muted">Membres</p>
              <div className="flex items-center gap-1">
                {card.members.map((m) => <Avatar key={m.id} id={m.id} name={m.name} color={m.color} size={28} />)}
                {canEdit && <MembersEditor cardId={card.id} selected={card.members} people={people} />}
                {!canEdit && card.members.length === 0 && <span className="text-sm text-muted">Aucun</span>}
              </div>
            </div>
            <div>
              <p className="mb-1 text-xs font-semibold uppercase tracking-wider text-muted">Étiquettes</p>
              <div className="flex flex-wrap items-center gap-1">
                {card.labels.map((l) => <LabelChip key={l.id} name={l.name} color={l.color} />)}
                {canEdit && <LabelsEditor cardId={card.id} boardId={boardId} selected={card.labels} labels={labels} />}
                {!canEdit && card.labels.length === 0 && <span className="text-sm text-muted">Aucune</span>}
              </div>
            </div>
            <div>
              <p className="mb-1 text-xs font-semibold uppercase tracking-wider text-muted">Échéance</p>
              {canEdit ? (
                <div className="flex flex-wrap items-center gap-2">
                  {card.dueLocal && (
                    <label className="flex items-center gap-1.5 text-sm">
                      <input
                        type="checkbox"
                        className="h-4 w-4 accent-green-700"
                        checked={done}
                        onChange={(e) => {
                          const v = e.target.checked;
                          run(async () => {
                            setDone(v);
                            await updateCard(card.id, { dueCompleted: v });
                          });
                        }}
                      />
                      Terminée
                    </label>
                  )}
                  <label className="sr-only" htmlFor="card-due">Date d’échéance</label>
                  <input
                    id="card-due"
                    type="datetime-local"
                    value={due.value}
                    onChange={(e) => due.set(e.target.value)}
                    onBlur={() => due.dirty && saveDue(due.value)}
                    className="rounded border border-line px-2 py-1 text-sm"
                  />
                  {card.dueLocal && (
                    <button type="button" className="text-xs text-muted hover:text-red-700" onClick={() => { due.set(""); saveDue(""); }}>
                      Retirer
                    </button>
                  )}
                  {card.due && <DueBadge due={card.due} />}
                </div>
              ) : card.due ? (
                <DueBadge due={card.due} />
              ) : (
                <span className="text-sm text-muted">Aucune</span>
              )}
            </div>
          </div>

          <div className="mt-4">
            <p className="mb-1 text-xs font-semibold uppercase tracking-wider text-muted">Chronomètre</p>
            <StopwatchControl cardId={card.id} total={card.stopwatch.total} startedAt={card.stopwatch.startedAt} canEdit={canEdit} />
          </div>

          <section className="mt-6">
            <h3 className="mb-2 font-semibold text-navy">Description</h3>
            {canEdit && editingDesc ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const v = desc.value.trim();
                  run(async () => { await updateCard(card.id, { description: v }, { description: desc.base }); desc.saved(v); setEditingDesc(false); });
                }}
                className="space-y-2"
              >
                <label className="sr-only" htmlFor="card-desc">Description</label>
                <textarea id="card-desc" autoFocus rows={6} value={desc.value} maxLength={20000} onChange={(e) => desc.set(e.target.value)} className="input w-full" />
                <ConflictNote field={desc} theirs={card.description ?? ""} />
                <div className="flex gap-2">
                  <button type="submit" disabled={pending} className="btn btn-primary">Enregistrer</button>
                  <button type="button" className="btn btn-ghost" onClick={() => { desc.reset(); setEditingDesc(false); }}>Annuler</button>
                </div>
              </form>
            ) : card.description ? (
              <div
                className={`whitespace-pre-wrap break-words rounded-md border border-line p-3 text-sm ${canEdit ? "cursor-text hover:bg-paper" : ""}`}
                onClick={() => canEdit && setEditingDesc(true)}
              >
                {card.description}
              </div>
            ) : canEdit ? (
              <button type="button" onClick={() => setEditingDesc(true)} className="w-full rounded-md bg-black/5 p-3 text-left text-sm text-muted hover:bg-black/10">
                Ajouter une description plus détaillée…
              </button>
            ) : (
              <p className="text-sm text-muted">Pas de description.</p>
            )}
          </section>
          {card.source && (
            <p className="mt-3 text-sm">
              <span className="text-muted">Origine : </span>
              <Link href={card.source.href} className="text-navy underline">{card.source.label}</Link>
            </p>
          )}
          <CustomFields cardId={card.id} boardId={boardId} fields={card.fields} canEdit={canEdit} />
          <Checklists checklists={card.checklists} canEdit={canEdit} people={people} />
          <Attachments cardId={card.id} attachments={card.attachments} coverId={card.coverId} canEdit={canEdit} />
          <ActivityFeed cardId={card.id} entries={card.timeline} people={people.filter((p) => p.id !== me.id)} me={me} canModerate={manager} canComment={card.shelved !== "corbeille"} />
          <p className="mt-6 text-xs text-muted">
            Créée {card.creator ? `par ${card.creator} ` : ""}le {new Date(card.createdAt).toLocaleString("fr-FR", { dateStyle: "long", timeStyle: "short", timeZone: "Europe/Paris" })}.
          </p>
          {error && <p role="alert" className="mt-3 rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
        </div>

        <aside className="w-full shrink-0 border-t border-line bg-paper/60 p-5 sm:w-60 sm:border-l sm:border-t-0 sm:pt-14">
          <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted">Actions</p>
          <div className="space-y-2">
            {card.shelved !== "corbeille" && <SubscribeButton cardId={card.id} on={card.subscribed} />}
            {canEdit && <AddChecklistButton cardId={card.id} />}
            {canEdit && <AttachButton cardId={card.id} />}
            {canEdit && (
              <Popover label="Déplacer la carte" className="w-64" buttonClassName="btn btn-outline w-full justify-start bg-white" button={<>→ Déplacer</>}>
                {(closePop) => (
                  <form
                    className="space-y-2"
                    onSubmit={(e) => {
                      e.preventDefault();
                      run(async () => {
                        if (moveBoard !== boardId) {
                          const lost = await moveCardLosses(card.id, moveBoard);
                          if (lost.length && !confirm(`Sur « ${target?.boardName} », cette carte perdra :\n${lost.map((l) => `• ${l}`).join("\n")}\n\nLa déplacer quand même ?`)) return;
                        }
                        await moveCard(card.id, moveList, 0);
                        closePop();
                        if (moveBoard !== boardId) router.push(`/taches/b/${moveBoard}?carte=${card.id}`, { scroll: false });
                      });
                    }}
                  >
                    <label className="label" htmlFor="move-board">Tableau</label>
                    <select id="move-board" className="input w-full" value={moveBoard} onChange={(e) => { setMoveBoard(e.target.value); setMoveList(targets.find((t) => t.boardId === e.target.value)?.lists[0]?.id ?? ""); }}>
                      {targets.map((t) => <option key={t.boardId} value={t.boardId}>{t.boardName}</option>)}
                    </select>
                    <label className="label" htmlFor="move-list">Liste</label>
                    <select id="move-list" className="input w-full" value={moveList} onChange={(e) => setMoveList(e.target.value)}>
                      {target?.lists.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
                    </select>
                    {target && target.lists.length === 0 && <p className="text-xs text-red-700">Ce tableau n’a aucune liste : créez-en une d’abord.</p>}
                    {moveBoard !== boardId && <p className="text-xs text-muted">Les personnes, étiquettes et champs qui existent aussi sur ce tableau suivent la carte. Le reste vous sera annoncé avant le déplacement.</p>}
                    <button type="submit" disabled={pending || !moveList} className="btn btn-primary w-full">Déplacer en haut de la liste</button>
                  </form>
                )}
              </Popover>
            )}
            {canEdit && (
              <button type="button" disabled={pending} className="btn btn-outline w-full justify-start bg-white" onClick={() => run(async () => { const id = await duplicateCard(card.id); router.push(cardPrefix + id, { scroll: false }); })}>
                ⧉ Dupliquer
              </button>
            )}
            <button
              type="button"
              className="btn btn-outline w-full justify-start bg-white"
              onClick={async () => {
                await navigator.clipboard?.writeText(`${location.origin}/taches/b/${boardId}?carte=${card.id}`).catch(() => {});
                setCopied(true);
                setTimeout(() => setCopied(false), 2000);
              }}
            >
              🔗 {copied ? "Lien copié" : "Copier le lien"}
            </button>
            {canEdit && (
              <button type="button" disabled={pending} className="btn btn-outline w-full justify-start bg-white" onClick={() => run(async () => { await archiveCard(card.id); close(); })}>
                ▤ Archiver
              </button>
            )}
            {canEdit && (
              <button
                type="button"
                disabled={pending}
                className="btn w-full justify-start border border-red-200 bg-white text-red-700 hover:bg-red-50"
                onClick={() => confirm(`Mettre la carte « ${card.name} » à la corbeille ? Vous pourrez la restaurer tant que la corbeille n’est pas vidée.`) && run(async () => { await deleteCard(card.id); close(); })}
              >
                🗑 Supprimer
              </button>
            )}
            {!canEditBoard && <p className="text-xs text-muted">Accès en lecture seule à ce tableau.</p>}
          </div>
        </aside>
      </div>
    </div>
  );
}
