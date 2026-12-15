import Link from "next/link";
import { Suspense } from "react";
import { db } from "@/lib/db";
import { searchWords } from "@/lib/search-norm";
import { deleteFile } from "@/lib/actions";
import { getChannelForUser, requireUser } from "@/lib/session";
import { formatBytes } from "@/lib/utils";
import { EmptyState, FileIcon, PageSkeleton } from "@/components/ui";
import { ChannelHeader } from "@/components/channel-header";
import { ConfirmAction } from "@/components/client/forms";
import { LocalTime } from "@/components/client/misc";

export const metadata = { title: "Fichiers" };

/**
 * Onglet Fichiers d'un canal : les fichiers partagés dans ses messages.
 * Visible des membres de l'équipe (et de tous pour une équipe publique, comme les téléchargements) ;
 * suppression par l'auteur du dépôt ou un propriétaire de l'équipe.
 */
async function Files({ params, searchParams }: PageProps<"/t/[team]/[channel]/files">) {
  const [{ team: teamSlug, channel: channelSlug }, sp] = await Promise.all([params, searchParams]);
  const user = await requireUser();
  const { team, channel, membership } = await getChannelForUser(teamSlug, channelSlug, user.id);
  const q = typeof sp.q === "string" ? sp.q.trim().slice(0, 100) : "";
  const byName = sp.tri === "nom";
  const files = await db.file.findMany({
    where: { channelId: channel.id, ...(q ? { AND: searchWords(q).map((w) => ({ searchText: { contains: w } })) } : {}) },
    orderBy: byName ? [{ name: "asc" }] : [{ createdAt: "desc" }],
    take: 500,
    include: { uploader: { select: { id: true, name: true } }, message: { select: { id: true, parentId: true, deletedAt: true } } },
  });
  const isOwner = membership?.role === "OWNER";
  const base = `/t/${team.slug}/${channel.slug}/files`;
  const sortHref = (tri: string) => `${base}?${new URLSearchParams({ ...(q ? { q } : {}), ...(tri === "nom" ? { tri } : {}) })}`;
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <ChannelHeader team={team} channel={channel} isMember={!!membership} />
      <div className="scrollbar-thin min-h-0 flex-1 overflow-y-auto bg-paper">
        <div className="mx-auto max-w-[920px] space-y-3 p-3 sm:p-6">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="mr-auto font-display text-lg font-semibold">Fichiers</h2>
            <form action={base} className="flex gap-2">
              {byName && <input type="hidden" name="tri" value="nom" />}
              <input name="q" defaultValue={q} placeholder="Rechercher un fichier" aria-label="Rechercher un fichier" className="input h-9 w-52 py-1" />
            </form>
            <span className="flex overflow-hidden rounded-md border border-line text-sm">
              <Link href={sortHref("date")} aria-current={!byName || undefined} className="px-3 py-1.5 aria-[current]:bg-navy-50 aria-[current]:text-navy">Récents</Link>
              <Link href={sortHref("nom")} aria-current={byName || undefined} className="border-l border-line px-3 py-1.5 aria-[current]:bg-navy-50 aria-[current]:text-navy">Nom</Link>
            </span>
          </div>
          {files.length === 0 ? (
            <EmptyState title={q ? "Aucun fichier trouvé" : "Aucun fichier"}>{q ? "Essayez un autre nom." : "Les fichiers joints aux messages de ce canal apparaîtront ici."}</EmptyState>
          ) : (
            <ul className="divide-y divide-line overflow-hidden rounded-lg bg-white shadow-[0_1px_3px_rgba(0,0,0,0.1)]">
              {files.map((f) => {
                const msg = f.message && !f.message.deletedAt ? f.message : null;
                const canDelete = f.uploaderId === user.id || isOwner;
                return (
                  <li key={f.id} className="flex items-center gap-3 px-3 py-2.5 sm:px-4">
                    <FileIcon mime={f.mimeType} name={f.name} size={30} />
                    <div className="min-w-0 flex-1">
                      <Link href={`/files/${f.id}`} className="block truncate text-sm font-semibold hover:text-navy hover:underline">{f.name}</Link>
                      <p className="truncate text-xs text-muted">
                        {f.uploader.name} · <LocalTime iso={f.createdAt.toISOString()} mode="list" /> · {formatBytes(f.size)}
                        {msg && (
                          <>
                            {" · "}
                            <Link href={`/t/${team.slug}/${channel.slug}/fil/${msg.parentId ?? msg.id}#msg-${msg.id}`} className="text-navy hover:underline">Voir le message</Link>
                          </>
                        )}
                      </p>
                    </div>
                    {canDelete && (
                      <ConfirmAction action={deleteFile.bind(null, f.id)} confirmText={`Supprimer « ${f.name} » ? Il ne sera plus disponible dans le message.`} className="rounded px-2 py-1 text-xs text-red-700 hover:bg-red-50">
                        Supprimer
                      </ConfirmAction>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}

export default function Page(props: PageProps<"/t/[team]/[channel]/files">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Files {...props} />
    </Suspense>
  );
}
