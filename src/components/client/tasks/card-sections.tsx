"use client";

import { useOptimistic, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  addChecklistItem,
  addComment,
  addLinkAttachment,
  createChecklist,
  deleteAttachment,
  deleteChecklist,
  deleteChecklistItem,
  deleteComment,
  editComment,
  moveChecklistItem,
  renameAttachment,
  setCardCover,
  setCardSubscription,
  updateChecklist,
  updateChecklistItem,
} from "@/lib/task-card-actions";
import { Avatar } from "@/components/ui";
import { batchTooHeavy } from "@/lib/upload-size";
import { Popover, useAction, useServerField, type Person } from "@/components/client/tasks/bits";
import { MoreMenu } from "@/components/client/message-actions";
import { errorOf } from "@/lib/read-json";

export type ChecklistData = {
  id: string;
  name: string;
  hideCompleted: boolean;
  items: { id: string; name: string; done: boolean; assignee: Person | null }[];
};
export type AttachmentData = {
  id: string;
  name: string;
  url: string | null;
  mimeType: string | null;
  size: number | null;
  createdAt: string;
  creator: string | null;
};
export type TimelineEntry =
  | { kind: "comment"; id: string; at: string; who: Person | null; text: string; edited: boolean; mine: boolean }
  | { kind: "action"; id: string; at: string; who: Person | null; text: string };

const fmt = (iso: string) => new Date(iso).toLocaleString("fr-FR", { dateStyle: "medium", timeStyle: "short", timeZone: "Europe/Paris" });
const size = (n: number | null) => (n === null ? "" : n < 1024 ? `${n} o` : n < 1048576 ? `${(n / 1024).toFixed(0)} Ko` : `${(n / 1048576).toFixed(1)} Mo`);
export const attachmentHref = (a: { id: string; url: string | null }) => a.url ?? `/api/taches/pieces-jointes/${a.id}`;

function SectionTitle({ icon, children, right }: { icon: string; children: React.ReactNode; right?: React.ReactNode }) {
  return (
    <div className="mb-2 flex items-center gap-2">
      <span aria-hidden="true" className="w-5 text-center text-muted">{icon}</span>
      <h3 className="font-semibold text-navy">{children}</h3>
      <div className="ml-auto flex items-center gap-1">{right}</div>
    </div>
  );
}

/* ---------- Abonnement ---------- */

export function SubscribeButton({ cardId, on }: { cardId: string; on: boolean }) {
  const { run } = useAction();
  const [sub, setSub] = useOptimistic(on);
  return (
    <button
      type="button"
      aria-pressed={sub}
      className={`btn w-full justify-start border ${sub ? "border-navy bg-navy text-white" : "border-line bg-white"}`}
      onClick={() => run(async () => { setSub(!sub); await setCardSubscription(cardId, !sub); })}
      title="Être prévenu des commentaires et des déplacements de cette carte"
    >
      👁 {sub ? "Suivie" : "Suivre"}
    </button>
  );
}

/* ---------- Checklists ---------- */

function ChecklistItemRow({
  item,
  canEdit,
  people,
  checklistId,
  index,
  count,
}: {
  item: ChecklistData["items"][number];
  canEdit: boolean;
  people: Person[];
  checklistId: string;
  index: number;
  count: number;
}) {
  const { run, error } = useAction();
  const [done, setDone] = useOptimistic(item.done);
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(item.name);
  return (
    <li className="group/item flex items-start gap-2 rounded px-1 py-1 hover:bg-paper" data-item>
      <input
        type="checkbox"
        aria-label={`${item.name} : terminé`}
        className="mt-0.5 h-4 w-4 shrink-0 accent-green-700"
        checked={done}
        disabled={!canEdit}
        onChange={(e) => {
          const v = e.target.checked;
          run(async () => { setDone(v); await updateChecklistItem(item.id, { done: v }); });
        }}
      />
      {editing ? (
        <form
          className="flex-1 space-y-1"
          onSubmit={(e) => {
            e.preventDefault();
            run(async () => { await updateChecklistItem(item.id, { name }); setEditing(false); });
          }}
        >
          <label className="sr-only" htmlFor={`item-${item.id}`}>Élément</label>
          <input id={`item-${item.id}`} autoFocus value={name} maxLength={1000} onChange={(e) => setName(e.target.value)} className="input w-full" onKeyDown={(e) => e.key === "Escape" && (e.stopPropagation(), setEditing(false))} />
          <div className="flex gap-2">
            <button className="btn btn-primary px-3 py-1 text-xs">Enregistrer</button>
            <button type="button" className="btn btn-ghost px-3 py-1 text-xs" onClick={() => { setName(item.name); setEditing(false); }}>Annuler</button>
          </div>
        </form>
      ) : (
        <span
          className={`min-w-0 flex-1 break-words text-sm ${done ? "text-muted line-through" : ""} ${canEdit ? "cursor-text" : ""}`}
          onClick={() => canEdit && setEditing(true)}
        >
          {item.name}
        </span>
      )}
      {item.assignee && <Avatar id={item.assignee.id} name={item.assignee.name} color={item.assignee.color} size={22} />}
      {canEdit && !editing && (
        <div className="opacity-100 sm:opacity-0 sm:group-hover/item:opacity-100 sm:focus-within:opacity-100 [&:has([aria-expanded=true])]:opacity-100">
          <MoreMenu
            label={`Options de « ${item.name} »`}
            items={[
              { label: "Modifier", onSelect: () => setEditing(true) },
              ...people.map((p) => ({ label: item.assignee?.id === p.id ? `✓ Attribué à ${p.name}` : `Attribuer à ${p.name}`, onSelect: () => run(() => updateChecklistItem(item.id, { assigneeId: item.assignee?.id === p.id ? null : p.id })) })),
              { label: "Monter", hidden: index === 0, onSelect: () => run(() => moveChecklistItem(item.id, checklistId, index - 1)) },
              { label: "Descendre", hidden: index === count - 1, onSelect: () => run(() => moveChecklistItem(item.id, checklistId, index + 1)) },
              { label: "Supprimer", danger: true, onSelect: () => confirm(`Supprimer « ${item.name} » ?`) && run(() => deleteChecklistItem(item.id)) },
            ]}
          />
        </div>
      )}
      {error && <p role="alert" className="text-xs text-red-700">{error}</p>}
    </li>
  );
}

function Checklist({ cl, canEdit, people }: { cl: ChecklistData; canEdit: boolean; people: Person[] }) {
  const { run, pending, error } = useAction();
  const [adding, setAdding] = useState(false);
  const [text, setText] = useState("");
  const [renaming, setRenaming] = useState(false);
  const [title, setTitle] = useState(cl.name);
  const total = cl.items.length;
  const done = cl.items.filter((i) => i.done).length;
  const pct = total ? Math.round((done / total) * 100) : 0;
  const shown = cl.hideCompleted ? cl.items.filter((i) => !i.done) : cl.items;
  return (
    <section className="mt-6" aria-label={`Checklist ${cl.name}`} data-checklist>
      {renaming ? (
        <form className="mb-2 flex gap-2" onSubmit={(e) => { e.preventDefault(); run(async () => { await updateChecklist(cl.id, { name: title }); setRenaming(false); }); }}>
          <label className="sr-only" htmlFor={`cl-${cl.id}`}>Nom de la checklist</label>
          <input id={`cl-${cl.id}`} autoFocus value={title} maxLength={200} onChange={(e) => setTitle(e.target.value)} className="input flex-1" />
          <button className="btn btn-primary">OK</button>
        </form>
      ) : (
        <SectionTitle
          icon="☑"
          right={
            <>
              {cl.items.some((i) => i.done) && (
                <button type="button" className="rounded px-2 py-1 text-xs text-muted hover:bg-black/5" onClick={() => canEdit && run(() => updateChecklist(cl.id, { hideCompleted: !cl.hideCompleted }))} disabled={!canEdit}>
                  {cl.hideCompleted ? `Afficher les terminés (${done})` : "Masquer les terminés"}
                </button>
              )}
              {canEdit && (
                <MoreMenu
                  label={`Options de la checklist ${cl.name}`}
                  items={[
                    { label: "Renommer", onSelect: () => setRenaming(true) },
                    { label: "Supprimer la checklist", danger: true, onSelect: () => confirm(`Supprimer la checklist « ${cl.name} » et ses ${total} éléments ?`) && run(() => deleteChecklist(cl.id)) },
                  ]}
                />
              )}
            </>
          }
        >
          {cl.name}
        </SectionTitle>
      )}
      <div className="mb-2 flex items-center gap-2 pl-7">
        <span className="w-9 text-right text-xs text-muted">{pct} %</span>
        <div className="h-2 flex-1 overflow-hidden rounded-full bg-black/10" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label={`${done} sur ${total} terminés`}>
          <div className={`h-full rounded-full transition-all ${pct === 100 ? "bg-green-600" : "bg-navy"}`} style={{ width: `${pct}%` }} />
        </div>
      </div>
      <ul className="space-y-0.5 pl-5">
        {shown.map((i) => <ChecklistItemRow key={i.id} item={i} canEdit={canEdit} people={people} checklistId={cl.id} index={cl.items.indexOf(i)} count={cl.items.length} />)}
        {cl.hideCompleted && done > 0 && <li className="px-1 py-1 text-xs text-muted">{done} élément{done > 1 ? "s" : ""} terminé{done > 1 ? "s" : ""} masqué{done > 1 ? "s" : ""}</li>}
      </ul>
      {canEdit && (adding ? (
        <form
          className="mt-1 space-y-2 pl-7"
          onSubmit={(e) => {
            e.preventDefault();
            if (!text.trim() || pending) return; // double Entrée : un seul élément
            run(async () => { await addChecklistItem(cl.id, text); setText(""); });
          }}
        >
          <label className="sr-only" htmlFor={`new-item-${cl.id}`}>Nouvel élément</label>
          <textarea
            id={`new-item-${cl.id}`}
            autoFocus
            rows={2}
            value={text}
            maxLength={1000}
            placeholder="Ajouter un élément"
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); (e.currentTarget.form as HTMLFormElement).requestSubmit(); }
              if (e.key === "Escape") { e.stopPropagation(); setAdding(false); }
            }}
            className="input w-full"
          />
          <div className="flex gap-2">
            <button disabled={pending} className="btn btn-primary">Ajouter</button>
            <button type="button" className="btn btn-ghost" onClick={() => setAdding(false)}>Fermer</button>
          </div>
        </form>
      ) : (
        <button type="button" className="ml-7 mt-1 rounded bg-black/5 px-3 py-1.5 text-sm hover:bg-black/10" onClick={() => setAdding(true)}>+ Ajouter un élément</button>
      ))}
      {error && <p role="alert" className="mt-1 pl-7 text-xs text-red-700">{error}</p>}
    </section>
  );
}

export function Checklists({ checklists, canEdit, people }: { checklists: ChecklistData[]; canEdit: boolean; people: Person[] }) {
  return <>{checklists.map((cl) => <Checklist key={cl.id} cl={cl} canEdit={canEdit} people={people} />)}</>;
}

export function AddChecklistButton({ cardId }: { cardId: string }) {
  const { run, pending, error } = useAction();
  const [name, setName] = useState("Checklist");
  return (
    <Popover label="Ajouter une checklist" className="w-64" buttonClassName="btn btn-outline w-full justify-start bg-white" button={<>☑ Checklist</>}>
      {(close) => (
        <form className="space-y-2" onSubmit={(e) => { e.preventDefault(); run(async () => { await createChecklist(cardId, name); setName("Checklist"); close(); }); }}>
          <label className="label" htmlFor="new-checklist">Titre</label>
          <input id="new-checklist" autoFocus value={name} maxLength={200} onChange={(e) => setName(e.target.value)} className="input w-full" onFocus={(e) => e.target.select()} />
          <button disabled={pending} className="btn btn-primary w-full">Ajouter</button>
          {error && <p role="alert" className="text-xs text-red-700">{error}</p>}
        </form>
      )}
    </Popover>
  );
}

/* ---------- Pièces jointes ---------- */

export function useUpload(cardId: string) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const upload = async (files: File[]) => {
    if (files.length === 0) return;
    const heavy = batchTooHeavy(files.slice(0, 10));
    if (heavy) return setError(heavy);
    setBusy(true);
    setError(null);
    const fd = new FormData();
    fd.set("cardId", cardId);
    files.slice(0, 10).forEach((f) => fd.append("files", f));
    try {
      const r = await fetch("/api/taches/pieces-jointes", { method: "POST", body: fd });
      if (!r.ok) setError(await errorOf(r, "L’envoi a échoué."));
      else router.refresh();
    } catch {
      setError("L’envoi a échoué. Vérifiez la connexion.");
    } finally {
      setBusy(false);
    }
  };
  return { upload, busy, error };
}

export function AttachButton({ cardId }: { cardId: string }) {
  const { upload, busy, error } = useUpload(cardId);
  const { run, pending, error: linkError } = useAction();
  const input = useRef<HTMLInputElement>(null);
  const [url, setUrl] = useState("");
  const [name, setName] = useState("");
  return (
    <Popover label="Ajouter une pièce jointe" className="w-72" buttonClassName="btn btn-outline w-full justify-start bg-white" button={<>📎 Pièce jointe</>}>
      {(close) => (
        <div className="space-y-3">
          <p className="font-semibold text-navy">Joindre</p>
          <input ref={input} type="file" multiple className="sr-only" id="attach-input" onChange={async (e) => { await upload([...(e.target.files ?? [])]); e.target.value = ""; close(); }} />
          <label htmlFor="attach-input" className="btn btn-primary w-full cursor-pointer justify-center">{busy ? "Envoi…" : "Un fichier de l’ordinateur"}</label>
          {error && <p role="alert" className="text-xs text-red-700">{error}</p>}
          <form className="space-y-2 border-t border-line pt-3" onSubmit={(e) => { e.preventDefault(); run(async () => { await addLinkAttachment(cardId, url, name); setUrl(""); setName(""); close(); }); }}>
            <label className="label" htmlFor="attach-url">Ou un lien</label>
            <input id="attach-url" type="url" required placeholder="https://…" value={url} onChange={(e) => setUrl(e.target.value)} className="input w-full" />
            <label className="label" htmlFor="attach-name">Nom (facultatif)</label>
            <input id="attach-name" value={name} maxLength={200} onChange={(e) => setName(e.target.value)} className="input w-full" />
            <button disabled={pending} className="btn btn-outline w-full">Joindre le lien</button>
            {linkError && <p role="alert" className="text-xs text-red-700">{linkError}</p>}
          </form>
        </div>
      )}
    </Popover>
  );
}

function AttachmentRow({ a, cardId, isCover, canEdit }: { a: AttachmentData; cardId: string; isCover: boolean; canEdit: boolean }) {
  const { run, error } = useAction();
  const image = a.mimeType?.startsWith("image/") && !a.mimeType.includes("svg");
  const href = attachmentHref(a);
  const ext = a.url ? "LIEN" : (a.name.split(".").pop() ?? "").slice(0, 4).toUpperCase() || "FICHIER";
  return (
    <li className="flex items-center gap-3 rounded-md p-1.5 hover:bg-paper" data-attachment>
      <a href={href} target="_blank" rel="noopener noreferrer" className="flex h-14 w-20 shrink-0 items-center justify-center overflow-hidden rounded bg-black/5 text-xs font-bold text-muted">
        {image ? <img src={`${href}?largeur=480`} alt="" className="h-full w-full object-cover" loading="lazy" /> : ext}
      </a>
      <div className="min-w-0 flex-1">
        <a href={href} target="_blank" rel="noopener noreferrer" className="block truncate text-sm font-semibold hover:underline">{a.name}</a>
        <p className="truncate text-xs text-muted">
          {fmt(a.createdAt)}{a.creator ? ` · ${a.creator}` : ""}{a.size !== null ? ` · ${size(a.size)}` : ""}{isCover ? " · Couverture" : ""}
        </p>
        {error && <p role="alert" className="text-xs text-red-700">{error}</p>}
      </div>
      <MoreMenu
        label={`Options de ${a.name}`}
        items={[
          { label: "Télécharger", hidden: Boolean(a.url), onSelect: () => { location.href = `${href}?download=1`; } },
          { label: "Renommer", hidden: !canEdit, onSelect: () => { const n = prompt("Nouveau nom", a.name); if (n && n.trim()) run(() => renameAttachment(a.id, n)); } },
          { label: isCover ? "Retirer la couverture" : "Utiliser comme couverture", hidden: !canEdit || !image, onSelect: () => run(() => setCardCover(cardId, isCover ? null : a.id)) },
          { label: "Supprimer", danger: true, hidden: !canEdit, onSelect: () => confirm(`Supprimer « ${a.name} » ?`) && run(() => deleteAttachment(a.id)) },
        ]}
      />
    </li>
  );
}

export function Attachments({ cardId, attachments, coverId, canEdit }: { cardId: string; attachments: AttachmentData[]; coverId: string | null; canEdit: boolean }) {
  const { upload, busy, error } = useUpload(cardId);
  const [over, setOver] = useState(false);
  if (attachments.length === 0 && !canEdit) return null;
  return (
    <section
      className={`mt-6 rounded-md ${over ? "outline-dashed outline-2 outline-navy/50" : ""}`}
      onDragOver={(e) => { if (canEdit && e.dataTransfer.types.includes("Files")) { e.preventDefault(); setOver(true); } }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => { if (!canEdit) return; e.preventDefault(); setOver(false); upload([...e.dataTransfer.files]); }}
      aria-label="Pièces jointes"
    >
      <SectionTitle icon="📎">Pièces jointes{attachments.length ? ` (${attachments.length})` : ""}</SectionTitle>
      {attachments.length === 0 ? (
        <p className="pl-7 text-sm text-muted">{busy ? "Envoi en cours…" : "Glissez des fichiers ici, ou utilisez « Pièce jointe » dans les actions."}</p>
      ) : (
        <ul className="space-y-1 pl-5">
          {attachments.map((a) => <AttachmentRow key={a.id} a={a} cardId={cardId} isCover={coverId === a.id} canEdit={canEdit} />)}
        </ul>
      )}
      {busy && attachments.length > 0 && <p className="pl-7 text-xs text-muted">Envoi en cours…</p>}
      {error && <p role="alert" className="pl-7 text-xs text-red-700">{error}</p>}
    </section>
  );
}

/* ---------- Commentaires et historique ---------- */

/** Zone de saisie avec suggestions « @Prénom Nom » parmi les personnes du tableau. */
function MentionTextarea({
  id,
  value,
  onChange,
  people,
  onSubmit,
  placeholder,
  autoFocus,
}: {
  id: string;
  value: string;
  onChange: (v: string) => void;
  people: Person[];
  onSubmit: () => void;
  placeholder?: string;
  autoFocus?: boolean;
}) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const [query, setQuery] = useState<string | null>(null);
  const [active, setActive] = useState(0);
  const matches = query === null ? [] : people.filter((p) => p.name.toLowerCase().split(/\s+/).some((w) => w.startsWith(query.toLowerCase())) || p.name.toLowerCase().startsWith(query.toLowerCase())).slice(0, 6);
  const detect = (el: HTMLTextAreaElement) => {
    const before = el.value.slice(0, el.selectionStart);
    const m = /(?:^|\s)@([\p{L}'-]{0,20}(?: [\p{L}'-]{0,20})?)$/u.exec(before);
    setQuery(m ? m[1] : null);
    setActive(0);
  };
  const pick = (p: Person) => {
    const el = ref.current!;
    const before = el.value.slice(0, el.selectionStart);
    const after = el.value.slice(el.selectionStart);
    const start = before.lastIndexOf("@");
    const next = `${before.slice(0, start)}@${p.name} ${after}`;
    onChange(next);
    setQuery(null);
    requestAnimationFrame(() => {
      const pos = start + p.name.length + 2;
      el.focus();
      el.setSelectionRange(pos, pos);
    });
  };
  return (
    <div className="relative">
      <textarea
        ref={ref}
        id={id}
        autoFocus={autoFocus}
        rows={3}
        value={value}
        maxLength={10000}
        placeholder={placeholder}
        onChange={(e) => { onChange(e.target.value); detect(e.target); }}
        onKeyDown={(e) => {
          if (matches.length && query !== null) {
            if (e.key === "ArrowDown") { e.preventDefault(); setActive((a) => (a + 1) % matches.length); return; }
            if (e.key === "ArrowUp") { e.preventDefault(); setActive((a) => (a - 1 + matches.length) % matches.length); return; }
            if (e.key === "Enter" || e.key === "Tab") { e.preventDefault(); pick(matches[active]); return; }
            if (e.key === "Escape") { e.stopPropagation(); setQuery(null); return; }
          }
          if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); onSubmit(); }
        }}
        role="combobox"
        aria-expanded={matches.length > 0}
        aria-controls={`${id}-mentions`}
        aria-autocomplete="list"
        className="input w-full"
      />
      {matches.length > 0 && (
        <ul id={`${id}-mentions`} role="listbox" className="absolute left-0 top-full z-20 mt-1 w-64 overflow-hidden rounded-md border border-line bg-white py-1 text-sm shadow-lg">
          {matches.map((p, i) => (
            <li key={p.id} role="option" aria-selected={i === active}>
              <button type="button" onMouseDown={(e) => { e.preventDefault(); pick(p); }} className={`flex w-full items-center gap-2 px-3 py-1.5 text-left ${i === active ? "bg-paper" : ""}`}>
                <Avatar id={p.id} name={p.name} color={p.color} size={20} /> {p.name}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Met en évidence les « @Prénom Nom » connus dans un commentaire. */
function CommentText({ text, people }: { text: string; people: Person[] }) {
  const names = people.map((p) => p.name).sort((a, b) => b.length - a.length).map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  if (names.length === 0) return <>{text}</>;
  const parts = text.split(new RegExp(`(@(?:${names.join("|")}))`, "g"));
  return <>{parts.map((p, i) => (i % 2 ? <span key={i} className="rounded bg-navy-50 px-0.5 font-semibold text-navy">{p}</span> : p))}</>;
}

function CommentItem({ e, people, canModerate }: { e: Extract<TimelineEntry, { kind: "comment" }>; people: Person[]; canModerate: boolean }) {
  const { run, pending, error } = useAction();
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(e.text);
  return (
    <li className="flex gap-2" data-comment>
      {e.who ? <Avatar id={e.who.id} name={e.who.name} color={e.who.color} size={30} /> : <span className="h-[30px] w-[30px] rounded-full bg-black/10" />}
      <div className="min-w-0 flex-1">
        <p className="text-xs text-muted"><span className="font-semibold text-text">{e.who?.name ?? "Ancien utilisateur"}</span> · {fmt(e.at)}{e.edited ? " · modifié" : ""}</p>
        {editing ? (
          <div className="mt-1 space-y-2">
            <MentionTextarea id={`edit-${e.id}`} autoFocus value={text} onChange={setText} people={people} onSubmit={() => run(async () => { await editComment(e.id, text); setEditing(false); })} />
            <div className="flex gap-2">
              <button type="button" disabled={pending} className="btn btn-primary" onClick={() => run(async () => { await editComment(e.id, text); setEditing(false); })}>Enregistrer</button>
              <button type="button" className="btn btn-ghost" onClick={() => { setText(e.text); setEditing(false); }}>Annuler</button>
            </div>
          </div>
        ) : (
          <div className="mt-0.5 whitespace-pre-wrap break-words rounded-md border border-line bg-white px-3 py-2 text-sm"><CommentText text={e.text} people={people} /></div>
        )}
        {!editing && (e.mine || canModerate) && (
          <p className="mt-0.5 flex gap-3 text-xs text-muted">
            {e.mine && <button type="button" className="hover:underline" onClick={() => setEditing(true)}>Modifier</button>}
            <button type="button" className="hover:text-red-700 hover:underline" onClick={() => confirm("Supprimer ce commentaire ?") && run(() => deleteComment(e.id))}>Supprimer</button>
          </p>
        )}
        {error && <p role="alert" className="text-xs text-red-700">{error}</p>}
      </div>
    </li>
  );
}

export function ActivityFeed({
  cardId,
  entries,
  people,
  me,
  canModerate,
  canComment = true,
}: {
  cardId: string;
  entries: TimelineEntry[];
  people: Person[];
  me: Person;
  canModerate: boolean;
  /** Carte à la corbeille : commentaires en lecture seule (audit du 23/12/2026) */
  canComment?: boolean;
}) {
  const { run, pending, error } = useAction();
  // Commentaire en cours gardé sur l'appareil, carte par carte (audit du 28/12/2026) : fermer la carte ne le perd plus, et
  // passer à une autre carte dans Activité ne l'envoie plus au mauvais endroit.
  const field = useServerField("", `carte:${cardId}:commentaire`);
  const text = field.value;
  const setText = field.set;
  const [details, setDetails] = useState(false);
  const shown = details ? entries : entries.filter((e) => e.kind === "comment");
  const send = () => text.trim() && !pending && run(async () => { await addComment(cardId, text); field.saved(""); });
  const actions = entries.length - entries.filter((e) => e.kind === "comment").length;
  return (
    <section className="mt-6" aria-label="Commentaires et historique">
      <SectionTitle
        icon="💬"
        right={actions > 0 && (
          <button type="button" aria-pressed={details} className="rounded px-2 py-1 text-xs text-muted hover:bg-black/5" onClick={() => setDetails(!details)}>
            {details ? "Masquer l’historique" : `Afficher l’historique (${actions})`}
          </button>
        )}
      >
        Commentaires
      </SectionTitle>
      {canComment && <div className="flex gap-2">
        <Avatar id={me.id} name={me.name} color={me.color} size={30} />
        <div className="min-w-0 flex-1 space-y-2">
          <label className="sr-only" htmlFor="new-comment">Écrire un commentaire</label>
          <MentionTextarea id="new-comment" value={text} onChange={setText} people={people} onSubmit={send} placeholder="Écrire un commentaire… (@ pour mentionner)" />
          {text.trim() && (
            <div className="flex items-center gap-2">
              <button type="button" disabled={pending} className="btn btn-primary" onClick={send}>Envoyer</button>
              <span className="text-xs text-muted">Ctrl + Entrée</span>
            </div>
          )}
          {error && <p role="alert" className="text-xs text-red-700">{error}</p>}
        </div>
      </div>}
      <ul className="mt-4 space-y-3">
        {shown.map((e) =>
          e.kind === "comment" ? (
            <CommentItem key={e.id} e={e} people={people} canModerate={canModerate} />
          ) : (
            <li key={e.id} className="flex gap-2 text-sm" data-action>
              {e.who ? <Avatar id={e.who.id} name={e.who.name} color={e.who.color} size={30} /> : <span className="h-[30px] w-[30px] shrink-0 rounded-full bg-black/10" />}
              <p className="min-w-0 flex-1 pt-1">
                <span className="font-semibold">{e.who?.name ?? "Quelqu’un"}</span> {e.text}
                <span className="block text-xs text-muted">{fmt(e.at)}</span>
              </p>
            </li>
          ),
        )}
      </ul>
    </section>
  );
}
