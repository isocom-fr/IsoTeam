"use client";

import { useEffect, useMemo, useState } from "react";
import { ImagePlus, Megaphone, Share2, X } from "lucide-react";
import { BANNER_COLORS, bannerColor } from "@/lib/announce";
import { crossPostTargets } from "@/lib/channel-actions";

export type Announcement = { headline: string; subheadline: string; color: string; image: File | null };
export const EMPTY_ANNOUNCEMENT: Announcement = { headline: "", subheadline: "", color: "navy", image: null };

/** Mégaphone de la barre de mise en forme : bascule Publication / Annonce, comme dans Teams (lot F). */
export function AnnouncementToggle({ on, onToggle }: { on: boolean; onToggle: () => void }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      aria-label={on ? "Revenir à une publication simple" : "Transformer en annonce"}
      title={on ? "Revenir à une publication simple" : "Annonce"}
      onMouseDown={(e) => { e.preventDefault(); onToggle(); }}
      className="inline-flex h-8 min-w-8 items-center justify-center rounded text-text/80 hover:bg-black/5 aria-pressed:bg-navy-50 aria-pressed:text-navy"
    >
      <Megaphone size={18} strokeWidth={1.75} aria-hidden />
    </button>
  );
}

/** Ligne discrète « Publier aussi dans : … » sous l'objet, avec une croix par canal (lot F). */
export function CrossPostSummary({ channelId, selected, onChange, onEdit }: { channelId: string; selected: string[]; onChange: (ids: string[]) => void; onEdit: () => void }) {
  const [list, setList] = useState<{ id: string; label: string }[]>([]);
  useEffect(() => {
    crossPostTargets(channelId).then(setList).catch(() => setList([]));
  }, [channelId]);
  if (!selected.length) return null;
  const label = (id: string) => list.find((c) => c.id === id)?.label ?? "…";
  return (
    <div className="flex flex-wrap items-center gap-1.5 border-b border-line px-4 py-1.5 text-xs text-muted">
      <button type="button" onClick={onEdit} className="flex items-center gap-1 hover:text-text">
        <Share2 size={13} aria-hidden /> Publier aussi dans :
      </button>
      {selected.map((id) => (
        <span key={id} className="flex items-center gap-1 rounded bg-paper px-1.5 py-0.5 text-text">
          {label(id)}
          <button type="button" aria-label={`Ne pas publier dans ${label(id)}`} onClick={() => onChange(selected.filter((x) => x !== id))} className="text-muted hover:text-text">
            <X size={12} aria-hidden />
          </button>
        </span>
      ))}
    </div>
  );
}

/** Bandeau d'annonce à remplir : titre en grand, sous-titre, couleur de la charte ou image. */
export function AnnouncementEditor({ value, onChange }: { value: Announcement; onChange: (v: Announcement) => void }) {
  const preview = useMemo(() => (value.image ? URL.createObjectURL(value.image) : null), [value.image]);
  useEffect(() => () => {
    if (preview) URL.revokeObjectURL(preview);
  }, [preview]);
  return (
    <div className="border-b border-line p-2">
      <div className="relative overflow-hidden rounded-md px-4 py-5 text-white" style={{ background: preview ? `center / cover no-repeat url(${preview})` : bannerColor(value.color) }}>
        {preview && <span className="absolute inset-0 bg-black/35" aria-hidden />}
        <input
          value={value.headline}
          onChange={(e) => onChange({ ...value, headline: e.target.value })}
          placeholder="Titre de l’annonce"
          aria-label="Titre de l’annonce"
          maxLength={120}
          className="relative block w-full bg-transparent font-display text-2xl font-bold outline-none placeholder:text-white/70"
        />
        <input
          value={value.subheadline}
          onChange={(e) => onChange({ ...value, subheadline: e.target.value })}
          placeholder="Sous-titre (facultatif)"
          aria-label="Sous-titre"
          maxLength={200}
          className="relative mt-1 block w-full bg-transparent text-sm outline-none placeholder:text-white/70"
        />
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-1.5">
        {BANNER_COLORS.map((c) => (
          <button
            key={c.id}
            type="button"
            title={c.label}
            aria-label={`Bandeau ${c.label}`}
            aria-pressed={!value.image && value.color === c.id}
            onClick={() => onChange({ ...value, color: c.id, image: null })}
            className={`h-6 w-6 rounded-full border-2 ${!value.image && value.color === c.id ? "border-text" : "border-transparent"}`}
            style={{ background: c.value }}
          />
        ))}
        <label className="ml-1 flex cursor-pointer items-center gap-1 rounded px-2 py-1 text-xs text-navy hover:bg-paper">
          <ImagePlus size={14} aria-hidden /> Image
          <input type="file" accept="image/png,image/jpeg,image/webp,image/gif" className="hidden" onChange={(e) => onChange({ ...value, image: e.target.files?.[0] ?? null })} />
        </label>
        {value.image && (
          <button type="button" className="flex items-center gap-1 text-xs text-muted hover:text-text" onClick={() => onChange({ ...value, image: null })}>
            <X size={12} aria-hidden /> Retirer l’image
          </button>
        )}
      </div>
    </div>
  );
}

/** Choix des autres canaux où publier une copie. */
export function CrossPostPicker({ channelId, selected, onChange, onClose }: { channelId: string; selected: string[]; onChange: (ids: string[]) => void; onClose: () => void }) {
  const [list, setList] = useState<{ id: string; label: string; team: string }[] | null>(null);
  useEffect(() => {
    crossPostTargets(channelId).then(setList).catch(() => setList([]));
  }, [channelId]);
  return (
    <div className="border-b border-line p-2">
      <div className="mb-1 flex items-center justify-between">
        <p className="text-xs font-semibold text-muted">Publier aussi dans (copie séparée, réponses séparées)</p>
        <button type="button" onClick={onClose} className="text-xs text-navy hover:underline">OK</button>
      </div>
      {list === null ? (
        <p className="text-xs text-muted">Chargement…</p>
      ) : list.length === 0 ? (
        <p className="text-xs text-muted">Aucun autre canal où vous pouvez publier.</p>
      ) : (
        <ul className="max-h-40 space-y-0.5 overflow-y-auto">
          {list.map((c) => (
            <li key={c.id}>
              <label className="flex items-center gap-2 rounded px-1 py-0.5 text-sm hover:bg-paper">
                <input type="checkbox" checked={selected.includes(c.id)} onChange={(e) => onChange(e.target.checked ? [...selected, c.id] : selected.filter((x) => x !== c.id))} />
                <span className="min-w-0 flex-1 truncate">{c.label}</span>
                <span className="shrink-0 text-xs text-muted">{c.team}</span>
              </label>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
