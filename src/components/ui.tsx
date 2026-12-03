import Link from "next/link";
import { fileKind, formatBytes, initials, type FileKind } from "@/lib/utils";

export function Avatar({ name, color, size = 32 }: { name: string; color: string; size?: number }) {
  return (
    <span
      className="inline-flex shrink-0 select-none items-center justify-center rounded-full font-semibold text-white"
      style={{ background: color, width: size, height: size, fontSize: size * 0.38 }}
      title={name}
    >
      {initials(name)}
    </span>
  );
}

export function TeamBadge({ name, color, size = 36 }: { name: string; color: string; size?: number }) {
  return (
    <span
      className="inline-flex shrink-0 select-none items-center justify-center rounded-lg font-display font-bold text-white"
      style={{ background: color, width: size, height: size, fontSize: size * 0.4 }}
      aria-hidden="true"
    >
      {initials(name)}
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
  other: { label: "FILE", bg: "#ece9e2", fg: "#57534e" },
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

export function FileChip({ file }: { file: { id: string; name: string; mimeType: string; size: number } }) {
  const isImage = file.mimeType.startsWith("image/");
  return (
    <Link
      href={`/files/${file.id}`}
      className="group flex max-w-full items-center gap-3 rounded-lg border border-line bg-paper/60 p-2 pr-3 transition hover:border-brand/40 hover:bg-brand-soft/40 sm:max-w-sm"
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
    </Link>
  );
}

const URL_RE = /(https?:\/\/[^\s<]+[^\s<.,;:!?)\]'"])/g;

export function MessageBody({ text }: { text: string }) {
  const parts = text.split(URL_RE);
  return (
    <div className="whitespace-pre-wrap break-words text-[15px] leading-relaxed">
      {parts.map((p, i) =>
        i % 2 === 1 ? (
          <a key={i} href={p} target="_blank" rel="noreferrer noopener" className="text-brand underline underline-offset-2">
            {p}
          </a>
        ) : (
          <MentionText key={i} text={p} />
        ),
      )}
    </div>
  );
}

function MentionText({ text }: { text: string }) {
  const parts = text.split(/(@[A-Z][a-z]+(?: [A-Z][a-z]+)?)/g);
  return (
    <>
      {parts.map((p, i) =>
        i % 2 === 1 ? (
          <span key={i} className="rounded bg-brand-soft px-1 font-semibold text-brand">
            {p}
          </span>
        ) : (
          p
        ),
      )}
    </>
  );
}

export function EmptyState({ title, children, action }: { title: string; children?: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-line bg-white/50 px-6 py-12 text-center">
      <svg width="56" height="56" viewBox="0 0 32 32" aria-hidden="true" className="mb-3 opacity-80">
        <path d="M5 17 16 8l11 9" fill="none" stroke="#0e5e5a" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        <circle cx="12" cy="22" r="2.4" fill="#0e5e5a" opacity=".35" />
        <circle cx="20" cy="22" r="2.4" fill="#e0703a" opacity=".6" />
      </svg>
      <h3 className="font-display text-lg font-semibold">{title}</h3>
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
