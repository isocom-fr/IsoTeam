"use client";

import Link from "next/link";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { PRESENCES, type PresenceKey } from "@/lib/presence";
import { initials } from "@/lib/utils";
import { sendQuickMessage } from "@/lib/actions";
import { anchorStyle } from "@/lib/anchor";
import { errorText } from "@/lib/user-error";
import { useOverlay } from "@/components/client/overlay";
import { Briefcase, ChevronRight, Mail, MessageCircle, Phone, SendHorizontal } from "lucide-react";

/* ---------- Présence : une seule requête groupée pour tous les avatars de la page, relue chaque minute ---------- */

const values = new Map<string, PresenceKey>();
/** Personnes « Absent du bureau » aujourd'hui (absence planifiée, lot L2). */
const ooo = new Set<string>();
const listeners = new Map<string, Set<() => void>>();
let pending = new Set<string>();
let timer: ReturnType<typeof setTimeout> | null = null;
let poll: ReturnType<typeof setInterval> | null = null;

async function load(ids: string[]) {
  for (let i = 0; i < ids.length; i += 200) {
    try {
      const r = await fetch(`/api/presence?ids=${ids.slice(i, i + 200).join(",")}`, { cache: "no-store" });
      if (!r.ok) continue;
      const { _ooo, ...data } = (await r.json()) as Record<string, PresenceKey> & { _ooo?: string[] };
      const away = new Set(_ooo ?? []);
      for (const [id, p] of Object.entries(data)) {
        const wasOoo = ooo.has(id);
        if (away.has(id)) ooo.add(id);
        else ooo.delete(id);
        if (values.get(id) === p && wasOoo === away.has(id)) continue;
        values.set(id, p);
        listeners.get(id)?.forEach((fn) => fn());
      }
    } catch {
      /* hors ligne : on garde les dernières valeurs */
    }
  }
}

function request(id: string) {
  pending.add(id);
  timer ??= setTimeout(() => {
    const ids = [...pending];
    pending = new Set();
    timer = null;
    void load(ids);
  }, 40);
  poll ??= setInterval(() => {
    if (document.visibilityState === "visible" && listeners.size) void load([...listeners.keys()]);
  }, 60_000);
}

function subscribe(id: string, fn: () => void) {
  const set = listeners.get(id) ?? new Set();
  set.add(fn);
  listeners.set(id, set);
  if (!values.has(id)) request(id);
  return () => {
    set.delete(fn);
    if (set.size === 0) listeners.delete(id);
  };
}

/** Rafraîchit tout de suite (après un changement de sa propre présence). */
export function refreshPresence(id?: string) {
  if (id) values.delete(id);
  void load(id ? [id] : [...listeners.keys()]);
}

export function usePresence(id: string) {
  return useSyncExternalStore(
    (fn) => subscribe(id, fn),
    () => values.get(id) ?? null,
    () => null,
  );
}

/** « Absent du bureau » aujourd'hui (absence planifiée en cours, télétravail exclu). */
export function useOutOfOffice(id: string) {
  return useSyncExternalStore(
    (fn) => subscribe(id, fn),
    () => ooo.has(id),
    () => false,
  );
}

/** Pastille « Absent du bureau » de Teams : cercle violet et flèche vers la gauche. */
export function OutOfOfficeIcon({ size = 12 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" aria-hidden className="rounded-full bg-white ring-2 ring-white">
      <circle cx="8" cy="8" r="6.5" fill="none" stroke="#b4009e" strokeWidth="2" />
      <path d="M11 8H5.4m2.4-2.6L5.2 8l2.6 2.6" fill="none" stroke="#b4009e" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/** Pastille de présence, comme dans Teams (vert, rouge, jaune, gris). */
export function PresenceIcon({ presence, size = 12, ring = true }: { presence: PresenceKey; size?: number; ring?: boolean }) {
  const c = PRESENCES[presence].color;
  const s = size;
  return (
    <svg width={s} height={s} viewBox="0 0 16 16" aria-hidden className={ring ? "rounded-full bg-white ring-2 ring-white" : ""}>
      {presence === "offline" ? (
        <>
          <circle cx="8" cy="8" r="6.5" fill="none" stroke={c} strokeWidth="2" />
          <path d="m5.5 5.5 5 5m0-5-5 5" stroke={c} strokeWidth="1.6" strokeLinecap="round" />
        </>
      ) : (
        <>
          <circle cx="8" cy="8" r="7.5" fill={c} />
          {presence === "available" && <path d="m4.8 8.2 2.2 2.2 4.2-4.6" fill="none" stroke="#fff" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />}
          {presence === "dnd" && <path d="M4.5 8h7" stroke="#fff" strokeWidth="2" strokeLinecap="round" />}
          {(presence === "away" || presence === "brb") && <path d="M8 4.5V8l2.3 1.6" fill="none" stroke="#fff" strokeWidth="1.6" strokeLinecap="round" />}
        </>
      )}
    </svg>
  );
}

/** Pastille posée en bas à droite d'un avatar. */
export function PresenceDot({ id, size }: { id: string; size: number }) {
  const p = usePresence(id);
  const away = useOutOfOffice(id);
  if (!p) return null;
  const s = Math.max(10, Math.round(size * 0.34));
  // Absence planifiée en cours : la pastille violette remplace la présence, comme dans Teams (lot L2).
  return (
    <span className="pointer-events-none absolute -bottom-px -right-px leading-none" title={away ? `Absent du bureau (${PRESENCES[p].label})` : PRESENCES[p].label}>
      {away ? <OutOfOfficeIcon size={s} /> : <PresenceIcon presence={p} size={s} />}
    </span>
  );
}

/* ---------- Carte de profil au survol (nom ou avatar), comme dans Teams ---------- */

type Mini = { id: string; name: string; title: string | null };
type Person = {
  id: string; name: string; title: string | null; email: string; color: string; presence: PresenceKey; status: string | null; location: string | null; lastSeen: string | null; me: boolean;
  department?: string | null; manager?: Mini | null; reports?: Mini[];
  /** Absent du bureau aujourd'hui (absence planifiée) : même information que la pastille de l'avatar */
  ooo?: boolean;
  /** Ligne directe (information) */
  ext?: string | null;
};

/** Bouton « Copier l'adresse e-mail » de la carte de profil. */
function CopyEmail({ email }: { email: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      onClick={() => void navigator.clipboard?.writeText(email).then(() => { setDone(true); setTimeout(() => setDone(false), 1500); })}
      className="ml-auto shrink-0 rounded px-1.5 py-0.5 text-xs text-muted hover:bg-paper hover:text-navy"
      title="Copier l’adresse e-mail"
    >
      {done ? "Copiée ✓" : "Copier"}
    </button>
  );
}

/** Responsable et équipe directe (renseignés par un administrateur). */
function Organisation({ p }: { p: Person }) {
  const [open, setOpen] = useState(false);
  const reports = p.reports ?? [];
  if (!p.manager && reports.length === 0) return null;
  return (
    <div className="space-y-2 border-t border-line px-5 py-4 text-[13px]">
      <p className="font-semibold">Organisation</p>
      {p.manager && (
        <p className="flex items-center gap-2">
          <span className="text-muted">Responsable :</span>
          <Link href={`/conversations/new?avec=${p.manager.id}`} className="truncate text-navy hover:underline">{p.manager.name}</Link>
        </p>
      )}
      {reports.length > 0 && (
        <>
          <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} className="text-navy hover:underline">
            {reports.length} personne{reports.length > 1 ? "s" : ""} dans son équipe {open ? "▴" : "▾"}
          </button>
          {open && (
            <ul className="max-h-32 space-y-1 overflow-y-auto">
              {reports.map((r) => (
                <li key={r.id}>
                  <Link href={`/conversations/new?avec=${r.id}`} className="text-navy hover:underline">{r.name}</Link>
                  {r.title && <span className="text-muted"> · {r.title}</span>}
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </div>
  );
}

const people = new Map<string, Person>();

function ago(iso: string | null) {
  if (!iso) return null;
  const min = Math.max(1, Math.round((Date.now() - new Date(iso).getTime()) / 60_000));
  if (min < 60) return `Il y a ${min} min`;
  const h = Math.round(min / 60);
  if (h < 24) return `Il y a ${h} h`;
  const d = Math.round(h / 24);
  return `Il y a ${d} jour${d > 1 ? "s" : ""}`;
}

function QuickMessage({ person }: { person: Person }) {
  const [text, setText] = useState("");
  const [state, setState] = useState<"idle" | "sending" | "sent" | "error">("idle");
  const [convId, setConvId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const send = async () => {
    if (!text.trim() || state === "sending") return;
    setState("sending");
    try {
      const r = await sendQuickMessage(person.id, text);
      if (r && "error" in r && r.error) throw new Error(r.error);
      setConvId(r?.conversationId ?? null);
      setText("");
      setState("sent");
    } catch (e) {
      setError(errorText(e, "Envoi impossible. Vérifiez la connexion."));
      setState("error");
    }
  };
  if (state === "sent")
    return (
      <p className="text-xs text-navy">
        Message envoyé. {convId && <Link href={`/conversations/${convId}`} className="underline">Ouvrir la conversation</Link>}
      </p>
    );
  return (
    <div>
      <div className="flex items-center gap-2">
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); void send(); } }}
          placeholder={person.me ? "M’envoyer une note rapide" : "Envoyer un message rapide"}
          aria-label={`Message rapide à ${person.name}`}
          maxLength={4000}
          className="h-9 min-w-0 flex-1 rounded-md bg-paper px-3 text-sm outline-none focus:ring-1 focus:ring-navy"
        />
        <button type="button" onClick={() => void send()} disabled={!text.trim() || state === "sending"} className="rounded p-1.5 text-muted hover:text-navy disabled:opacity-50" aria-label="Envoyer">
          <SendHorizontal size={18} strokeWidth={1.75} aria-hidden />
        </button>
      </div>
      {state === "error" && <p role="alert" className="mt-1 text-xs text-red-700">{error}</p>}
    </div>
  );
}

/** Texte et pastille de présence d'une fiche : l'absence planifiée passe avant l'activité dans IsoTeams. */
function presenceText(p: Person) {
  if (p.ooo) return "Absent du bureau";
  return (p.presence === "offline" || p.presence === "away") && ago(p.lastSeen) ? `Dernière connexion ${ago(p.lastSeen)!.toLowerCase()}` : PRESENCES[p.presence].label;
}
function PersonIcon({ p, size, ring = true }: { p: Person; size: number; ring?: boolean }) {
  return p.ooo ? <OutOfOfficeIcon size={size} /> : <PresenceIcon presence={p.presence} size={size} ring={ring} />;
}

function Card({ p }: { p: Person }) {
  const status = presenceText(p);
  const iconBtn = "inline-flex h-9 w-9 items-center justify-center rounded-md text-text/80 hover:bg-paper hover:text-navy";
  return (
    <>
      <div className="px-5 pb-3 pt-5">
        <div className="flex items-center gap-4">
          <span className="relative inline-flex shrink-0">
            <span className="relative inline-flex h-[72px] w-[72px] items-center justify-center overflow-hidden rounded-full text-2xl font-semibold text-white" style={{ background: p.color }}>
              {initials(p.name)}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={`/api/photo/u/${p.id}`} alt="" className="absolute inset-0 h-full w-full object-cover" />
            </span>
            <span className="absolute -bottom-0.5 -right-0.5"><PersonIcon p={p} size={22} /></span>
          </span>
          <div className="min-w-0">
            <p className="truncate text-[15px] font-semibold">{p.name}</p>
            {p.title && <p className="truncate text-xs text-muted">{p.title}</p>}
          </div>
        </div>
        <div className="mt-3 flex gap-1">
          <Link href={`/conversations/new?avec=${p.id}`} className={iconBtn} aria-label="Conversation" title="Conversation">
            <MessageCircle size={18} strokeWidth={1.75} aria-hidden />
          </Link>
          <a href={`mailto:${p.email}`} className={iconBtn} aria-label="Envoyer un e-mail" title="Envoyer un e-mail">
            <Mail size={18} strokeWidth={1.75} aria-hidden />
          </a>
        </div>
      </div>
      <div className="space-y-3 border-t border-line px-5 py-4">
        <QuickMessage person={p} />
        <div className="flex items-center gap-2 rounded-md border border-line px-3 py-2.5 text-[13px] font-semibold">
          <PersonIcon p={p} size={16} ring={false} />
          <span className="min-w-0 truncate">{status}</span>
        </div>
        {(p.status || p.location) && <p className="text-xs text-text/80">{[p.location, p.status ? `« ${p.status} »` : null].filter(Boolean).join(" · ")}</p>}
      </div>
      <div className="space-y-3 border-t border-line px-5 py-4 text-[13px]">
        <p className="flex items-center gap-1 font-semibold">Profil <ChevronRight size={14} aria-hidden /></p>
        <p className="flex items-center gap-3">
          <Mail size={18} strokeWidth={1.5} className="shrink-0 text-text/70" aria-hidden />
          <a href={`mailto:${p.email}`} className="min-w-0 truncate text-navy hover:underline">{p.email}</a>
          <CopyEmail email={p.email} />
        </p>
        {p.title && (
          <p className="flex items-center gap-3">
            <Briefcase size={18} strokeWidth={1.5} className="shrink-0 text-text/70" aria-hidden />
            <span className="truncate">{p.title}</span>
          </p>
        )}
        {p.department && <p className="flex items-center gap-3"><span aria-hidden="true" className="w-[18px] shrink-0 text-center text-text/70">🏷</span><span className="truncate">Service : {p.department}</span></p>}
      </div>
      <Organisation p={p} />
    </>
  );
}

/** Grande photo avec présence (fenêtre de profil). */
function BigPhoto({ p, size }: { p: Person; size: number }) {
  return (
    <span className="relative inline-flex shrink-0">
      <span className="relative inline-flex items-center justify-center overflow-hidden rounded-full font-semibold text-white" style={{ background: p.color, width: size, height: size, fontSize: size / 3 }}>
        {initials(p.name)}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={`/api/photo/u/${p.id}`} alt="" className="absolute inset-0 h-full w-full object-cover" />
      </span>
      <span className="absolute bottom-1 right-1"><PersonIcon p={p} size={26} /></span>
    </span>
  );
}

type ProfileTab = "apercu" | "profil" | "organisation";

/**
 * Carte de profil en grande fenêtre (lot D4), au clic sur un avatar ou un nom : grande photo et présence, boutons
 * Conversation et Organisation, onglets Vue d'ensemble / Profil / Organisation. Le survol garde la petite carte.
 */
function ProfileDialog({ p, onClose }: { p: Person; onClose: () => void }) {
  const [tab, setTab] = useState<ProfileTab>("apercu");
  const box = useRef<HTMLDivElement>(null);
  useOverlay(true, onClose);
  // Une seule fois, à l'ouverture (audit du 28/12/2026) : à chaque rafraîchissement, le curseur était arraché au message rapide.
  useEffect(() => box.current?.focus(), []);
  const status = presenceText(p);
  const reports = p.reports ?? [];
  const tabs: [ProfileTab, string][] = [["apercu", "Vue d’ensemble"], ["profil", "Profil"], ["organisation", "Organisation"]];
  const person = (m: { id: string; name: string; title: string | null }, label?: string) => (
    <Link href={`/conversations/new?avec=${m.id}`} onClick={onClose} className="flex items-center gap-3 rounded-md p-2 hover:bg-paper">
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-navy-50 text-xs font-semibold text-navy">{initials(m.name)}</span>
      <span className="min-w-0">
        {label && <span className="block text-[11px] uppercase tracking-wide text-muted">{label}</span>}
        <span className="block truncate font-medium">{m.name}</span>
        {m.title && <span className="block truncate text-xs text-muted">{m.title}</span>}
      </span>
    </Link>
  );
  return (
    // Rendue dans un portail : les clics ne remontent pas vers l'élément d'origine (ligne, lien…).
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/40 p-3" onClick={(e) => e.stopPropagation()} onContextMenu={(e) => e.stopPropagation()} onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={box} tabIndex={-1} role="dialog" aria-modal="true" aria-label={`Profil de ${p.name}`} className="flex max-h-[90vh] w-full max-w-[760px] flex-col overflow-hidden rounded-xl bg-white text-left text-sm text-text shadow-2xl outline-none sm:flex-row">
        <div className="flex shrink-0 flex-col items-center gap-3 border-b border-line bg-paper px-6 py-6 text-center sm:w-[260px] sm:border-b-0 sm:border-r">
          <BigPhoto p={p} size={120} />
          <div>
            <p className="text-lg font-semibold">{p.name}</p>
            {p.title && <p className="text-xs text-muted">{p.title}</p>}
            <p className="mt-1 flex items-center justify-center gap-1.5 text-xs"><PersonIcon p={p} size={12} ring={false} /> {status}</p>
          </div>
          <div className="flex gap-2">
            <Link href={`/conversations/new?avec=${p.id}`} onClick={onClose} className="btn btn-primary h-8 px-3 text-xs"><MessageCircle size={15} aria-hidden /> Conversation</Link>
            <button type="button" onClick={() => setTab("organisation")} className="btn btn-ghost h-8 px-3 text-xs">Organisation</button>
          </div>
        </div>
        <div className="flex min-h-0 min-w-0 flex-1 flex-col">
          <div className="flex items-center gap-4 border-b border-line px-5">
            {tabs.map(([t, l]) => (
              <button key={t} type="button" onClick={() => setTab(t)} aria-pressed={tab === t} className={`-mb-px border-b-2 py-3 text-sm ${tab === t ? "border-navy font-semibold text-navy" : "border-transparent text-muted hover:text-text"}`}>
                {l}
              </button>
            ))}
            <button type="button" onClick={onClose} className="ml-auto rounded p-1 text-muted hover:bg-black/5" aria-label="Fermer">✕</button>
          </div>
          <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-5">
            {tab === "apercu" && (
              <>
                {!p.me && <QuickMessage person={p} />}
                {(p.status || p.location) && (
                  <div className="rounded-md border border-line px-3 py-2.5">
                    <p className="mb-0.5 text-xs font-semibold text-muted">Statut</p>
                    <p>{[p.location, p.status ? `« ${p.status} »` : null].filter(Boolean).join(" · ")}</p>
                  </div>
                )}
                <div className="space-y-2">
                  <p className="text-xs font-semibold text-muted">Coordonnées</p>
                  <p className="flex items-center gap-3"><Mail size={18} strokeWidth={1.5} className="shrink-0 text-text/70" aria-hidden /><a href={`mailto:${p.email}`} className="min-w-0 truncate text-navy hover:underline">{p.email}</a><CopyEmail email={p.email} /></p>
                  {p.ext && <p className="flex items-center gap-3"><Phone size={18} strokeWidth={1.5} className="shrink-0 text-text/70" aria-hidden /><span>Ligne directe : {p.ext}</span></p>}
                </div>
                {p.manager && <div><p className="mb-1 text-xs font-semibold text-muted">Responsable</p>{person(p.manager)}</div>}
              </>
            )}
            {tab === "profil" && (
              <dl className="grid grid-cols-[8rem_1fr] gap-x-3 gap-y-2.5">
                <dt className="text-muted">Nom</dt><dd>{p.name}</dd>
                {p.title && <><dt className="text-muted">Fonction</dt><dd>{p.title}</dd></>}
                {p.department && <><dt className="text-muted">Service</dt><dd>{p.department}</dd></>}
                <dt className="text-muted">E-mail</dt>
                <dd className="flex min-w-0 items-center gap-2"><a href={`mailto:${p.email}`} className="truncate text-navy hover:underline">{p.email}</a><CopyEmail email={p.email} /></dd>
                {p.location && <><dt className="text-muted">Lieu aujourd’hui</dt><dd>{p.location}</dd></>}
              </dl>
            )}
            {tab === "organisation" && (
              <div className="space-y-4">
                {p.manager ? <div>{person(p.manager, "Responsable")}</div> : <p className="text-muted">Aucun responsable renseigné.</p>}
                <div>
                  <p className="mb-1 text-xs font-semibold text-muted">{reports.length ? `${reports.length} personne${reports.length > 1 ? "s" : ""} dans son équipe` : "Personne dans son équipe"}</p>
                  {reports.map((r) => <div key={r.id}>{person(r)}</div>)}
                </div>
                <p className="text-xs text-muted">Responsable et service sont renseignés par un administrateur.</p>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

/**
 * Carte de profil au survol (ou au clic) d'un avatar ou d'un nom, comme dans Teams.
 * `inline` : le déclencheur est un nom dans une ligne de texte.
 */
export function ProfileCardTrigger({ id, children, inline = false }: { id: string; children: React.ReactNode; inline?: boolean }) {
  const [open, setOpen] = useState(false);
  const [person, setPerson] = useState<Person | null>(people.get(id) ?? null);
  const [error, setError] = useState(false);
  const [pos, setPos] = useState<React.CSSProperties>({});
  const [big, setBig] = useState(false);
  const ref = useRef<HTMLSpanElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const clear = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  };
  useEffect(() => () => clear(), []);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    const onScroll = (e: Event) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    window.addEventListener("scroll", onScroll, true);
    return () => { document.removeEventListener("mousedown", onDown); document.removeEventListener("keydown", onKey); window.removeEventListener("scroll", onScroll, true); };
  }, [open]);
  const fetchPerson = () => {
    setError(false);
    fetch(`/api/people/${id}`, { cache: "no-store" })
      .then((res) => (res.ok ? (res.json() as Promise<Person>) : Promise.reject(new Error())))
      .then((p) => {
        people.set(id, p);
        setPerson(p);
      })
      .catch(() => setError(true));
  };
  const show = () => {
    clear();
    if (open) return;
    setPos(anchorStyle(ref.current, 340, 440));
    setOpen(true);
    fetchPerson();
  };
  // Clic : grande fenêtre de profil (lot D4) ; le survol garde la petite carte.
  const openBig = () => {
    clear();
    setOpen(false);
    setBig(true);
    fetchPerson();
  };
  const hoverIn = () => {
    clear();
    if (big) return;
    if (!open) timer.current = setTimeout(show, 400);
  };
  const hoverOut = () => {
    clear();
    // Le champ « message rapide » en cours de saisie garde la carte ouverte.
    timer.current = setTimeout(() => {
      if (!ref.current?.contains(document.activeElement) || document.activeElement?.tagName !== "INPUT") setOpen(false);
    }, 300);
  };
  const p = person?.id === id ? person : null;
  return (
    <span ref={ref} className={`relative ${inline ? "inline" : "inline-flex h-fit shrink-0"}`} onMouseEnter={hoverIn} onMouseLeave={hoverOut}>
      <button
        type="button"
        onClick={openBig}
        aria-expanded={open}
        aria-haspopup="dialog"
        className={inline ? "font-semibold hover:text-navy hover:underline" : "inline-flex items-start rounded-full outline-none focus-visible:ring-2 focus-visible:ring-navy"}
        aria-label={inline ? undefined : "Voir la carte de profil"}
      >
        {children}
      </button>
      {open && (
        <div role="dialog" aria-label="Carte de profil" style={pos} className="z-50 overflow-y-auto rounded-lg border border-line bg-white text-left text-sm font-normal text-text shadow-2xl">
          {error && <p className="p-5 text-muted">Profil indisponible.</p>}
          {!error && !p && <p className="p-5 text-muted">Chargement…</p>}
          {p && <Card p={p} />}
        </div>
      )}
      {big &&
        createPortal(
          p ? (
            <ProfileDialog p={p} onClose={() => setBig(false)} />
          ) : (
            <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/40" onPointerDown={() => setBig(false)}>
              <p className="rounded-lg bg-white px-5 py-4 text-sm text-muted">{error ? "Profil indisponible." : "Chargement…"}</p>
            </div>
          ),
          document.body,
        )}
    </span>
  );
}
