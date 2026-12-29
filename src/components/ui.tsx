
import { LogoMark } from "@/components/logo";
import { PresenceDot, ProfileCardTrigger } from "@/components/client/presence";
import { isGifUrl } from "@/lib/emojis";
import { fileKind, formatBytes, initials, type FileKind } from "@/lib/utils";

/**
 * Photo par-dessus les initiales : si la personne ou l'équipe n'a pas de photo, le serveur renvoie
 * un pixel transparent et les initiales sur fond de couleur restent visibles.
 */
function Photo({ src }: { src: string }) {
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={src} alt="" loading="lazy" decoding="async" className="absolute inset-0 h-full w-full rounded-[inherit] object-cover" />;
}

/**
 * Avatar : initiales sur fond de couleur, photo par-dessus. Avec `id` et une taille d'au moins 24 px,
 * la pastille de présence s'affiche (désactivable avec presence={false}). `card` : clic = carte de profil.
 */
export function Avatar({ name, color, size = 32, id, presence = true, card = false }: { name: string; color: string; size?: number; id?: string | null; presence?: boolean; card?: boolean }) {
  const circle = (
    <span
      className="relative inline-flex shrink-0 select-none items-center justify-center overflow-hidden rounded-full font-semibold text-white"
      style={{ background: color, width: size, height: size, fontSize: size * 0.38 }}
      title={name}
    >
      {initials(name)}
      {id && <Photo src={`/api/photo/u/${id}`} />}
    </span>
  );
  const dotted = id && presence && size >= 24 ? (
    // Taille fixe : dans une ligne flexible, le cadre ne s'étire pas (la pastille reste sur la photo) et reste centré.
    <span className="relative inline-flex shrink-0" style={{ width: size, height: size }}>
      {circle}
      <PresenceDot id={id} size={size} />
    </span>
  ) : circle;
  return id && card ? <ProfileCardTrigger id={id}>{dotted}</ProfileCardTrigger> : dotted;
}

export function TeamBadge({ name, color, size = 36, id }: { name: string; color: string; size?: number; id?: string | null }) {
  return (
    <span
      className="relative inline-flex shrink-0 select-none items-center justify-center overflow-hidden rounded-md font-display font-semibold text-white"
      style={{ background: color, width: size, height: size, fontSize: size * 0.4 }}
      aria-hidden="true"
    >
      {initials(name)}
      {id && <Photo src={`/api/photo/t/${id}`} />}
    </span>
  );
}

const KIND_STYLE: Record<FileKind, { label: string; bg: string; fg: string }> = {
  image: { label: "IMG", bg: "#efe4fb", fg: "#6b3fa0" },
  pdf: { label: "PDF", bg: "#fde4e1", fg: "#b42318" },
  text: { label: "DOC", bg: "#e1ecfb", fg: "#1d4f91" },
  sheet: { label: "XLS", bg: "#dff3e4", fg: "#1f7a3a" },
  slides: { label: "PPT", bg: "#fdebd8", fg: "#b45309" },
  archive: { label: "ZIP", bg: "#ece9e2", fg: "#57534e" },
  other: { label: "Fich.", bg: "#ece9e2", fg: "#57534e" },
};

export function FileIcon({ mime, name, size = 36 }: { mime: string; name: string; size?: number }) {
  const s = KIND_STYLE[fileKind(mime, name)];
  return (
    <span
      className="inline-flex shrink-0 items-center justify-center rounded-md text-[10px] font-bold tracking-wide"
      style={{ background: s.bg, color: s.fg, width: size, height: size }}
      aria-hidden="true"
    >
      {s.label}
    </span>
  );
}

/**
 * Pièce jointe d'un message. `<a>` et non `<Link>` (audit du 28/12/2026) : Next préchargeait l'adresse de chaque fichier
 * visible, et téléchargeait donc toutes les pièces jointes d'une conversation dès son ouverture.
 */
export function FileChip({ file, href }: { file: { id: string; name: string; mimeType: string; size: number }; href?: string }) {
  const isImage = file.mimeType.startsWith("image/");
  // Image (capture collée, photo) : affichée dans le message, comme dans Teams ; clic = taille réelle.
  if (isImage && file.mimeType !== "image/svg+xml")
    return (
      <a href={href ?? `/files/${file.id}`} target={href ? "_blank" : undefined} rel={href ? "noopener" : undefined} className="block max-w-full" title={file.name}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={`/api/files/${file.id}?largeur=960`} alt={file.name} loading="lazy" className="max-h-64 max-w-full rounded-md border border-line object-contain sm:max-w-sm" />
      </a>
    );
  return (
    <a
      href={href ?? `/files/${file.id}`}
      target={href ? "_blank" : undefined}
      className="group flex max-w-full items-center gap-3 rounded-md border border-line bg-white p-2 pr-3 transition hover:border-navy/40 hover:bg-navy-50/50 sm:max-w-sm"
    >
      {isImage ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={`/api/files/${file.id}`} alt="" className="h-10 w-10 rounded-md object-cover" />
      ) : (
        <FileIcon mime={file.mimeType} name={file.name} size={40} />
      )}
      <span className="min-w-0">
        <span className="block truncate text-sm font-medium group-hover:text-brand">{file.name}</span>
        <span className="block text-xs text-muted">{formatBytes(file.size)}</span>
      </span>
    </a>
  );
}

const URL_RE = /(https?:\/\/[^\s<]+[^\s<.,;:!?)\]'"])/g;

function escapeRe(s: string) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Texte d'un message : liens cliquables et @mentions des membres en surbrillance. */
export function MessageBody({ text, names = [], className = "", renderText = (s: string): React.ReactNode => s }: { text: string; names?: string[]; className?: string; renderText?: (s: string) => React.ReactNode }) {
  const mentionRe = names.length
    ? new RegExp(`(@(?:${[...names].sort((a, b) => b.length - a.length).map(escapeRe).join("|")}))`, "g")
    : null;
  const parts = text.split(URL_RE);
  return (
    <div className={`whitespace-pre-wrap break-words text-[14px] leading-relaxed ${className}`}>
      {parts.map((p, i) =>
        i % 2 === 1 && isGifUrl(p) ? (
          // eslint-disable-next-line @next/next/no-img-element -- GIF animé servi par le CDN KLIPY
          <img key={i} src={p} alt="GIF" loading="lazy" referrerPolicy="no-referrer" className="my-1 block max-h-60 max-w-full rounded-md sm:max-w-xs" />
        ) : i % 2 === 1 ? (
          <a key={i} href={p} target="_blank" rel="noreferrer noopener" className="text-navy-600 underline underline-offset-2">
            {p}
          </a>
        ) : mentionRe ? (
          p.split(mentionRe).map((q, j) =>
            j % 2 === 1 ? (
              <span key={`${i}-${j}`} className="font-semibold text-coral-700">{q.slice(1)}</span>
            ) : (
              <span key={`${i}-${j}`}>{renderText(q)}</span>
            ),
          )
        ) : (
          <span key={i}>{renderText(p)}</span>
        ),
      )}
    </div>
  );
}

export function EmptyState({ title, children, action }: { title: string; children?: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center rounded-lg border border-dashed border-line bg-white/60 px-6 py-12 text-center">
      <LogoMark size={56} className="mb-3 opacity-80" />
      <h3 className="font-display text-base font-semibold text-navy">{title}</h3>
      {children && <div className="mt-1 max-w-sm text-sm text-muted">{children}</div>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function Skeleton({ className = "" }: { className?: string }) {
  return <div className={`animate-pulse rounded-md bg-black/[0.06] ${className}`} />;
}

export function PageSkeleton() {
  return (
    <div className="space-y-4 p-4 sm:p-6">
      <Skeleton className="h-8 w-56" />
      <Skeleton className="h-4 w-80 max-w-full" />
      <div className="space-y-3 pt-4">
        {[0, 1, 2].map((i) => (
          <Skeleton key={i} className="h-24 w-full" />
        ))}
      </div>
    </div>
  );
}
