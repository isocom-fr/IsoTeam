"use client";

import { useEffect, useOptimistic, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { addProjectManager, createBoard, deleteBoard, removeProjectManager, renameBoard, setBoardMember, toggleProjectFavorite } from "@/lib/task-actions";
import { ActionForm, SubmitButton } from "@/components/client/forms";
import { Avatar } from "@/components/ui";

export type Person = { id: string; name: string; color: string };

/** Ferme une fenêtre contextuelle au clic extérieur ou sur Échap. */
export function useDismiss(open: boolean, close: () => void, ref: React.RefObject<HTMLElement | null>) {
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent | TouchEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) close();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("touchstart", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("touchstart", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open, close, ref]);
}

/** Bouton + fenêtre contextuelle ancrée. */
export function Popover({
  label,
  button,
  children,
  align = "left",
  className = "",
  buttonClassName = "",
}: {
  label: string;
  button: React.ReactNode;
  children: (close: () => void) => React.ReactNode;
  align?: "left" | "right";
  className?: string;
  buttonClassName?: string;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const close = () => setOpen(false);
  useDismiss(open, close, ref);
  return (
    <div ref={ref} className="relative">
      <button type="button" aria-label={label} title={label} aria-expanded={open} onClick={() => setOpen(!open)} className={buttonClassName}>
        {button}
      </button>
      {open && (
        <div role="dialog" aria-label={label} className={`absolute top-full z-50 mt-1 w-72 rounded-lg border border-line bg-white p-3 text-sm text-text shadow-xl ${align === "right" ? "right-0" : "left-0"} ${className}`}>
          {children(close)}
        </div>
      )}
    </div>
  );
}

export function useAction() {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const run = (fn: () => Promise<unknown>) =>
    start(async () => {
      setError(null);
      try {
        await fn();
      } catch (e) {
        if (e && typeof e === "object" && "digest" in e && String((e as { digest: string }).digest).startsWith("NEXT_REDIRECT")) throw e;
        setError(e instanceof Error ? e.message : "Une erreur est survenue.");
      }
    });
  return { pending, error, run, setError };
}

export function FavoriteStar({ projectId, on }: { projectId: string; on: boolean }) {
  const [, start] = useTransition();
  const [fav, setFav] = useOptimistic(on);
  const label = fav ? "Retirer des favoris" : "Ajouter aux favoris";
  return (
    <button
      type="button"
      aria-pressed={fav}
      aria-label={label}
      title={label}
      onClick={(e) => {
        e.preventDefault();
        start(async () => {
          setFav(!fav);
          await toggleProjectFavorite(projectId, !fav);
        });
      }}
      className={`rounded p-1 text-lg leading-none drop-shadow transition ${fav ? "text-white" : "text-white/40 hover:text-white/90"}`}
    >
      {fav ? "★" : "☆"}
    </button>
  );
}

/** « Partager » : membres du tableau (éditeur ou lecteur), gérés par les gestionnaires du projet. */
export function ShareBoard({
  boardId,
  members,
  people,
  canManage,
  personal,
}: {
  boardId: string;
  members: (Person & { role: "EDITOR" | "VIEWER" })[];
  people: Person[];
  canManage: boolean;
  personal: boolean;
}) {
  const { pending, error, run } = useAction();
  const [q, setQ] = useState("");
  const ids = new Set(members.map((m) => m.id));
  const candidates = people.filter((p) => !ids.has(p.id) && p.name.toLowerCase().includes(q.toLowerCase())).slice(0, 8);
  return (
    <Popover
      label="Membres du tableau"
      align="right"
      className="w-80"
      buttonClassName="btn btn-outline bg-white/90"
      button={<>Partager</>}
    >
      {() => (
        <div className="space-y-3">
          <p className="font-semibold text-navy">Membres du tableau</p>
          {personal && <p className="text-xs text-muted">Projet personnel : visible de vous seul. Créez un projet pour travailler à plusieurs.</p>}
          <ul className="max-h-60 space-y-1 overflow-y-auto">
            {members.map((m) => (
              <li key={m.id} className="flex items-center gap-2">
                <Avatar id={m.id} name={m.name} color={m.color} size={26} />
                <span className="min-w-0 flex-1 truncate">{m.name}</span>
                {canManage && !personal ? (
                  <>
                    <label className="sr-only" htmlFor={`role-${m.id}`}>Rôle de {m.name}</label>
                    <select
                      id={`role-${m.id}`}
                      value={m.role}
                      disabled={pending}
                      onChange={(e) => run(() => setBoardMember(boardId, m.id, e.target.value as "EDITOR" | "VIEWER"))}
                      className="rounded border border-line bg-white px-1 py-0.5 text-xs"
                    >
                      <option value="EDITOR">Éditeur</option>
                      <option value="VIEWER">Lecteur</option>
                    </select>
                    <button
                      type="button"
                      aria-label={`Retirer ${m.name}`}
                      title="Retirer du tableau"
                      disabled={pending}
                      onClick={() => run(() => setBoardMember(boardId, m.id, null))}
                      className="rounded px-1 text-muted hover:bg-red-50 hover:text-red-700"
                    >
                      ×
                    </button>
                  </>
                ) : (
                  <span className="text-xs text-muted">{m.role === "EDITOR" ? "Éditeur" : "Lecteur"}</span>
                )}
              </li>
            ))}
          </ul>
          {canManage && !personal && (
            <div>
              <label className="sr-only" htmlFor="share-q">Ajouter une personne</label>
              <input id="share-q" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Ajouter une personne…" className="input w-full" />
              {q && (
                <ul className="mt-1 max-h-48 overflow-y-auto rounded border border-line">
                  {candidates.length === 0 && <li className="px-2 py-1.5 text-xs text-muted">Personne ne correspond.</li>}
                  {candidates.map((p) => (
                    <li key={p.id}>
                      <button
                        type="button"
                        disabled={pending}
                        onClick={() => run(async () => { await setBoardMember(boardId, p.id, "EDITOR"); setQ(""); })}
                        className="flex w-full items-center gap-2 px-2 py-1.5 text-left hover:bg-paper"
                      >
                        <Avatar id={p.id} name={p.name} color={p.color} size={22} /> {p.name}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
          {error && <p role="alert" className="text-xs text-red-700">{error}</p>}
        </div>
      )}
    </Popover>
  );
}

/** Menu ⋯ du tableau : renommer, supprimer (gestionnaires). */
export function BoardMenu({ boardId, name, projectHref }: { boardId: string; name: string; projectHref: string }) {
  const { pending, error, run } = useAction();
  const [value, setValue] = useState(name);
  const router = useRouter();
  return (
    <Popover
      label="Options du tableau"
      align="right"
      buttonClassName="rounded p-1.5 text-white hover:bg-white/15"
      button={<svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="1.8" /><circle cx="12" cy="12" r="1.8" /><circle cx="19" cy="12" r="1.8" /></svg>}
    >
      {(close) => (
        <div className="space-y-3">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              run(async () => { await renameBoard(boardId, value); close(); });
            }}
            className="space-y-2"
          >
            <label className="label" htmlFor="board-name">Nom du tableau</label>
            <input id="board-name" value={value} onChange={(e) => setValue(e.target.value)} maxLength={120} className="input w-full" />
            <button type="submit" disabled={pending} className="btn btn-primary w-full">Renommer</button>
          </form>
          <button type="button" className="btn btn-ghost w-full" onClick={() => router.push(projectHref)}>Paramètres du projet</button>
          <button
            type="button"
            disabled={pending}
            className="btn w-full text-red-700 hover:bg-red-50"
            onClick={() => {
              if (confirm(`Supprimer le tableau « ${name} » et toutes ses cartes ? Cette action est définitive.`)) run(() => deleteBoard(boardId));
            }}
          >
            Supprimer le tableau
          </button>
          {error && <p role="alert" className="text-xs text-red-700">{error}</p>}
        </div>
      )}
    </Popover>
  );
}

/** « + » des onglets de tableaux : crée un tableau dans le projet (gestionnaires). */
export function NewBoardButton({ projectId }: { projectId: string }) {
  return (
    <Popover label="Nouveau tableau" buttonClassName="rounded-md px-2 py-1.5 text-white/90 hover:bg-white/15" button={<span aria-hidden="true">+</span>}>
      {() => (
        <ActionForm action={createBoard.bind(null, projectId)} className="space-y-2">
          <label className="label" htmlFor="nb-name">Nom du nouveau tableau</label>
          <input id="nb-name" name="name" required maxLength={120} autoFocus className="input w-full" />
          <SubmitButton pendingText="Création…">Créer le tableau</SubmitButton>
        </ActionForm>
      )}
    </Popover>
  );
}

/** Gestionnaires d'un projet partagé : ajout et retrait (il en reste toujours un). */
export function ProjectManagers({ projectId, managers, people }: { projectId: string; managers: Person[]; people: Person[] }) {
  const { pending, error, run } = useAction();
  const [userId, setUserId] = useState("");
  const ids = new Set(managers.map((m) => m.id));
  return (
    <div className="space-y-3">
      <ul className="space-y-1.5">
        {managers.map((m) => (
          <li key={m.id} className="flex items-center gap-2">
            <Avatar id={m.id} name={m.name} color={m.color} size={26} />
            <span className="min-w-0 flex-1 truncate text-sm">{m.name}</span>
            {managers.length > 1 && (
              <button type="button" disabled={pending} onClick={() => run(() => removeProjectManager(projectId, m.id))} className="rounded px-2 py-0.5 text-xs text-muted hover:bg-red-50 hover:text-red-700">
                Retirer
              </button>
            )}
          </li>
        ))}
      </ul>
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (!userId) return;
          const fd = new FormData();
          fd.set("userId", userId);
          run(async () => {
            const r = await addProjectManager(projectId, undefined, fd);
            if (r?.error) throw new Error(r.error);
            setUserId("");
          });
        }}
      >
        <label className="sr-only" htmlFor="add-manager">Ajouter un gestionnaire</label>
        <select id="add-manager" value={userId} onChange={(e) => setUserId(e.target.value)} className="input min-w-0 flex-1">
          <option value="">Ajouter un gestionnaire…</option>
          {people.filter((p) => !ids.has(p.id)).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
        <button type="submit" disabled={pending || !userId} className="btn btn-outline">Ajouter</button>
      </form>
      {error && <p role="alert" className="text-xs text-red-700">{error}</p>}
    </div>
  );
}
