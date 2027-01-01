import Link from "next/link";
import { X } from "lucide-react";
import { Avatar, FileIcon } from "@/components/ui";
import { LocalTime } from "@/components/client/misc";
import { formatBytes } from "@/lib/utils";

/**
 * Panneau « Détails » d'un canal ou d'une conversation (lot C3), à droite (plein écran sur téléphone) :
 * personnes avec leur présence, éléments épinglés, 5 derniers fichiers avec « Tout voir ».
 * Ouvert par ?details=1 : il remplace les accès dispersés sans les supprimer.
 */
export function DetailsPanel({
  closeHref,
  people,
  pinned,
  files,
  allFilesHref,
  addPeople,
}: {
  closeHref: string;
  people: { id: string; name: string; color: string; title?: string | null; role?: string }[];
  pinned: { id: string; href: string; author: string; text: string }[];
  files: { id: string; name: string; mimeType: string; size: number; createdAt: Date; href: string }[];
  allFilesHref?: string;
  /** Formulaire d'ajout (conversations de groupe) */
  addPeople?: React.ReactNode;
}) {
  const h = "mb-2 text-xs font-semibold uppercase tracking-wide text-muted";
  return (
    <aside aria-label="Détails" className="scrollbar-thin fixed inset-0 z-40 overflow-y-auto bg-white md:static md:z-auto md:w-80 md:shrink-0 md:border-l md:border-line">
      <div className="sticky top-0 flex items-center justify-between border-b border-line bg-white px-4 py-3">
        <h2 className="font-semibold">Détails</h2>
        <Link prefetch={false} href={closeHref} scroll={false} className="rounded p-1 text-muted hover:bg-black/5 hover:text-text" aria-label="Fermer les détails">
          <X size={18} aria-hidden />
        </Link>
      </div>
      <div className="space-y-6 p-4">
        <section>
          <h3 className={h}>Personnes ({people.length})</h3>
          <ul className="space-y-1.5">
            {people.map((p) => (
              <li key={p.id} className="flex items-center gap-2.5 text-sm">
                <Avatar id={p.id} name={p.name} color={p.color} size={32} card />
                <span className="min-w-0 flex-1">
                  <span className="block truncate">{p.name}</span>
                  {(p.title || p.role) && <span className="block truncate text-xs text-muted">{[p.role, p.title].filter(Boolean).join(" · ")}</span>}
                </span>
              </li>
            ))}
          </ul>
          {addPeople && <div className="mt-3">{addPeople}</div>}
        </section>
        <section>
          <h3 className={h}>Épinglés ({pinned.length})</h3>
          {pinned.length === 0 ? (
            <p className="text-sm text-muted">Aucun élément épinglé.</p>
          ) : (
            <ul className="space-y-2">
              {pinned.map((p) => (
                <li key={p.id}>
                  <Link prefetch={false} href={p.href} className="block rounded-md border border-line px-3 py-2 text-sm hover:bg-paper">
                    <span className="block text-xs font-semibold text-muted">{p.author}</span>
                    <span className="line-clamp-2">{p.text || "(sans texte)"}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
        <section>
          <div className="mb-2 flex items-center justify-between">
            <h3 className={h.replace("mb-2 ", "")}>Fichiers récents</h3>
            {allFilesHref && (
              <Link prefetch={false} href={allFilesHref} className="text-xs font-semibold text-navy hover:underline">
                Tout voir
              </Link>
            )}
          </div>
          {files.length === 0 ? (
            <p className="text-sm text-muted">Aucun fichier partagé.</p>
          ) : (
            <ul className="space-y-1.5">
              {files.map((f) => (
                <li key={f.id}>
                  <Link prefetch={false} href={f.href} className="flex items-center gap-2.5 rounded-md px-1 py-1 hover:bg-paper">
                    <FileIcon mime={f.mimeType} name={f.name} size={28} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm">{f.name}</span>
                      <span className="block text-xs text-muted">
                        <LocalTime iso={f.createdAt.toISOString()} mode="list" /> · {formatBytes(f.size)}
                      </span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </aside>
  );
}

/** Bouton « Détails » de l'en-tête (lien qui ouvre ou ferme le panneau). */
export function DetailsButton({ href, open }: { href: string; open: boolean }) {
  return (
    <Link prefetch={false}
      href={href}
      scroll={false}
      aria-pressed={open}
      className={`inline-flex items-center gap-1.5 rounded px-2 py-1.5 text-sm hover:bg-black/5 ${open ? "font-semibold text-navy" : "text-muted hover:text-navy"}`}
      title="Détails"
    >
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
        <rect x="3.5" y="4" width="17" height="16" rx="2" />
        <path d="M14.5 4v16" />
      </svg>
      <span className="hidden sm:inline">Détails</span>
    </Link>
  );
}
