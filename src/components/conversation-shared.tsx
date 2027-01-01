import Link from "next/link";
import { db } from "@/lib/db";
import { extractLinks } from "@/lib/links";
import { normSearch } from "@/lib/search-norm";
import { formatBytes } from "@/lib/utils";
import { EmptyState, FileIcon } from "@/components/ui";
import { LocalTime } from "@/components/client/misc";
import { SharedUpload } from "@/components/client/conversation-tools";

export type SharedType = "recents" | "fichiers" | "liens" | "medias";
export const SHARED_TYPES: [SharedType, string][] = [
  ["recents", "Récents"],
  ["fichiers", "Fichiers"],
  ["liens", "Liens"],
  ["medias", "Médias"],
];

const isMedia = (mime: string) => (mime.startsWith("image/") && mime !== "image/svg+xml") || mime.startsWith("video/");

/**
 * Onglet « Partagé » d'une conversation (lot D3) : fichiers, liens et médias échangés, filtre par mot clé,
 * vignettes récentes et tableau Nom / Date de partage / Partagé par. Limité à l'historique visible par la personne.
 */
export async function ConversationShared({
  conversationId,
  historyFrom,
  type,
  q,
}: {
  conversationId: string;
  historyFrom: Date | null;
  type: SharedType;
  q: string;
}) {
  const since = historyFrom ? { createdAt: { gte: historyFrom } } : {};
  const [files, linkMsgs] = await Promise.all([
    type === "liens"
      ? Promise.resolve([])
      : db.chatFile.findMany({
          where: { conversationId, message: { deletedAt: null, ...since } },
          orderBy: { createdAt: "desc" },
          take: 500,
          include: { uploader: { select: { name: true } } },
        }),
    type === "fichiers" || type === "medias"
      ? Promise.resolve([])
      : db.chatMessage.findMany({
          where: { conversationId, deletedAt: null, kind: "message", ...since, OR: [{ body: { contains: "http" } }, { html: { contains: "href" } }] },
          orderBy: { createdAt: "desc" },
          take: 400,
          select: { id: true, body: true, html: true, createdAt: true, author: { select: { name: true } } },
        }),
  ]);
  const words = normSearch(q).split(/\s+/).filter(Boolean);
  const match = (...texts: (string | null | undefined)[]) => {
    const t = normSearch(texts.filter(Boolean).join(" "));
    return words.every((w) => t.includes(w));
  };
  type Row =
    | { kind: "file"; key: string; at: Date; by: string; f: (typeof files)[number] }
    | { kind: "link"; key: string; at: Date; by: string; url: string; title: string | null; messageId: string };
  const fileRows: Row[] = files
    .filter((f) => (type === "medias" ? isMedia(f.mimeType) : type === "fichiers" ? !isMedia(f.mimeType) : true))
    .filter((f) => match(f.name, f.uploader.name))
    .map((f) => ({ kind: "file", key: f.id, at: f.createdAt, by: f.uploader.name, f }));
  const seen = new Set<string>();
  const linkRows: Row[] = linkMsgs.flatMap((m) =>
    extractLinks(m.html, m.body)
      .filter((l) => {
        if (seen.has(l.url)) return false;
        seen.add(l.url);
        return match(l.url, l.title, m.author.name);
      })
      .map((l) => ({ kind: "link" as const, key: `${m.id}:${l.url}`, at: m.createdAt, by: m.author.name, url: l.url, title: l.title, messageId: m.id })),
  );
  const rows = [...fileRows, ...linkRows].sort((a, b) => b.at.getTime() - a.at.getTime()).slice(0, type === "recents" ? 100 : 500);
  const thumbs = files.filter((f) => isMedia(f.mimeType) && f.mimeType.startsWith("image/")).slice(0, 8);
  const base = `/conversations/${conversationId}/partage`;
  const href = (t: SharedType) => `${base}?${new URLSearchParams({ ...(t !== "recents" ? { type: t } : {}), ...(q ? { q } : {}) })}`;

  return (
    <div className="scrollbar-thin min-h-0 flex-1 overflow-y-auto bg-canvas">
      <div className="mx-auto max-w-[920px] space-y-4 p-3 sm:p-6">
        <div className="flex flex-wrap items-center gap-2">
          <span className="flex gap-1.5" role="tablist" aria-label="Type">
            {SHARED_TYPES.map(([t, label]) => (
              <Link key={t} href={href(t)} role="tab" aria-selected={type === t} className={`rounded-full border px-3 py-1 text-xs ${type === t ? "border-navy bg-navy text-white" : "border-line bg-white hover:bg-paper"}`}>
                {label}
              </Link>
            ))}
          </span>
          <form action={base} className="ml-auto flex items-center gap-2">
            {type !== "recents" && <input type="hidden" name="type" value={type} />}
            <input name="q" defaultValue={q} placeholder="Filtrer par mot clé" aria-label="Filtrer par mot clé" className="input h-8 w-48 text-[13px]" />
          </form>
          <SharedUpload conversationId={conversationId} />
        </div>

        {type === "recents" && !q && thumbs.length > 0 && (
          <div className="grid grid-cols-4 gap-2 sm:grid-cols-8">
            {thumbs.map((f) => (
              <a key={f.id} href={`/api/files/${f.id}`} target="_blank" rel="noopener noreferrer" className="block aspect-square overflow-hidden rounded-md border border-line bg-white" title={f.name}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={`/api/files/${f.id}?largeur=480`} alt={f.name} loading="lazy" className="h-full w-full object-cover" />
              </a>
            ))}
          </div>
        )}

        {rows.length === 0 ? (
          <EmptyState title={q ? "Aucun résultat" : "Rien de partagé pour l’instant"}>
            {q ? `Rien ne correspond à « ${q} ».` : "Les fichiers, liens, images et vidéos envoyés dans cette conversation apparaîtront ici."}
          </EmptyState>
        ) : (
          <div className="card overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-line text-xs text-muted">
                <tr>
                  <th className="px-3 py-2 font-semibold">Nom</th>
                  <th className="hidden px-3 py-2 font-semibold sm:table-cell">Date de partage</th>
                  <th className="hidden px-3 py-2 font-semibold sm:table-cell">Partagé par</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {rows.map((r) => (
                  <tr key={r.key} className="hover:bg-paper/60">
                    <td className="max-w-0 px-3 py-2">
                      {r.kind === "file" ? (
                        <a href={`/api/files/${r.f.id}`} target="_blank" rel="noopener noreferrer" className="flex items-center gap-2.5">
                          <FileIcon mime={r.f.mimeType} name={r.f.name} size={28} />
                          <span className="min-w-0">
                            <span className="block truncate font-medium hover:underline">{r.f.name}</span>
                            <span className="block text-xs text-muted">{formatBytes(r.f.size)}</span>
                          </span>
                        </a>
                      ) : (
                        <span className="flex items-center gap-2.5">
                          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded bg-navy-50 text-navy" aria-hidden>🔗</span>
                          <span className="min-w-0">
                            <a href={r.url} target="_blank" rel="noopener noreferrer" className="block truncate font-medium hover:underline">{r.title ?? r.url}</a>
                            <Link href={`/conversations/${conversationId}?m=${r.messageId}`} className="block truncate text-xs text-muted hover:underline">Voir le message</Link>
                          </span>
                        </span>
                      )}
                    </td>
                    <td className="hidden whitespace-nowrap px-3 py-2 text-xs text-muted sm:table-cell"><LocalTime iso={r.at.toISOString()} mode="list" /></td>
                    <td className="hidden px-3 py-2 sm:table-cell">{r.by}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
