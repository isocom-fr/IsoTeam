import Link from "next/link";
import { Suspense } from "react";
import { db } from "@/lib/db";
import { searchWords } from "@/lib/search-norm";
import { liveFile } from "@/lib/channel-overview";
import { deleteFile } from "@/lib/actions";
import { getChannelForUser, requireUser } from "@/lib/session";
import { formatBytes } from "@/lib/utils";
import { EmptyState, FileIcon, PageSkeleton } from "@/components/ui";
import { ChannelHeader, channelLabel } from "@/components/channel-header";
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
  // Filtres « Tous / Fichiers / Liens » (lot C3) : les liens viennent de l'index rempli à l'écriture des messages.
  const type = sp.type === "fichiers" || sp.type === "liens" ? sp.type : "tous";
  // « … » de l'en-tête aussi sur l'onglet Fichiers (même menu que Publications) : état lu avec les fichiers.
  const [files, links, state] = await Promise.all([
    type === "liens"
      ? Promise.resolve([])
      : db.file.findMany({
          where: { channelId: channel.id, ...liveFile, ...(q ? { AND: searchWords(q).map((w) => ({ searchText: { contains: w } })) } : {}) },
          orderBy: byName ? [{ name: "asc" }] : [{ createdAt: "desc" }],
          take: 500,
          include: { uploader: { select: { id: true, name: true } }, message: { select: { id: true, parentId: true, deletedAt: true } } },
        }),
    type === "fichiers"
      ? Promise.resolve([])
      : db.messageLink.findMany({
          where: {
            channelId: channel.id,
            message: { deletedAt: null },
            ...(q ? { OR: [{ url: { contains: q, mode: "insensitive" as const } }, { title: { contains: q, mode: "insensitive" as const } }] } : {}),
          },
          orderBy: byName ? [{ title: "asc" }, { url: "asc" }] : [{ createdAt: "desc" }],
          take: 500,
          include: { message: { select: { id: true, parentId: true, author: { select: { name: true } } } } },
        }),
    membership ? db.channelState.findUnique({ where: { userId_channelId: { userId: user.id, channelId: channel.id } }, select: { notifLevel: true, favoriteAt: true, hidden: true } }) : null,
  ]);
  const isOwner = membership?.role === "OWNER";
  const base = `/t/${team.slug}/${channel.slug}/files`;
  const href = (p: { tri?: string; type?: string }) => {
    const tri = p.tri ?? (byName ? "nom" : "date");
    const t = p.type ?? type;
    return `${base}?${new URLSearchParams({ ...(q ? { q } : {}), ...(tri === "nom" ? { tri } : {}), ...(t !== "tous" ? { type: t } : {}) })}`;
  };
  const sortHref = (tri: string) => href({ tri });
  type Row = { kind: "file"; at: Date; f: (typeof files)[number] } | { kind: "link"; at: Date; l: (typeof links)[number] };
  const rows: Row[] = [...files.map((f) => ({ kind: "file" as const, at: f.createdAt, f })), ...links.map((l) => ({ kind: "link" as const, at: l.createdAt, l }))];
  if (!byName) rows.sort((a, b) => b.at.getTime() - a.at.getTime());
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <ChannelHeader
        team={team}
        channel={channel}
        isMember={!!membership}
        tab="fichiers"
        menu={
          membership
            ? {
                channelId: channel.id,
                name: channelLabel(channel),
                href: `/t/${team.slug}/${channel.slug}`,
                teamHref: `/t/${team.slug}`,
                favorite: !!state?.favoriteAt,
                hidden: !!state?.hidden,
                unread: false,
                notifLevel: state?.notifLevel ?? "mentions",
                isOwner: membership.role === "OWNER",
                isDefault: channel.isDefault,
                oldestFirst: user.channelOldestFirst,
              }
            : undefined
        }
      />
      <div className="scrollbar-thin min-h-0 flex-1 overflow-y-auto bg-canvas">
        <div className="mx-auto max-w-[920px] space-y-3 p-3 sm:p-6">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="font-display text-lg font-semibold">Fichiers</h2>
            <span className="mr-auto flex gap-1" role="tablist" aria-label="Type">
              {(
                [
                  ["tous", "Tous"],
                  ["fichiers", "Fichiers"],
                  ["liens", "Liens"],
                ] as const
              ).map(([t, label]) => (
                <Link key={t} href={href({ type: t })} role="tab" aria-selected={type === t} className={`rounded-full border px-2.5 py-1 text-xs ${type === t ? "border-navy bg-navy text-white" : "border-line bg-white hover:bg-paper"}`}>
                  {label}
                </Link>
              ))}
            </span>
            <form action={base} className="flex gap-2">
              {byName && <input type="hidden" name="tri" value="nom" />}
              {type !== "tous" && <input type="hidden" name="type" value={type} />}
              <input name="q" defaultValue={q} placeholder={type === "liens" ? "Rechercher un lien" : "Rechercher"} aria-label="Rechercher" className="input h-9 w-52 py-1" />
            </form>
            <span className="flex overflow-hidden rounded-md border border-line text-sm">
              <Link href={sortHref("date")} aria-current={!byName || undefined} className="px-3 py-1.5 aria-[current]:bg-navy-50 aria-[current]:text-navy">Récents</Link>
              <Link href={sortHref("nom")} aria-current={byName || undefined} className="border-l border-line px-3 py-1.5 aria-[current]:bg-navy-50 aria-[current]:text-navy">Nom</Link>
            </span>
          </div>
          {rows.length === 0 ? (
            <EmptyState title={q ? "Aucun résultat" : type === "liens" ? "Aucun lien" : "Aucun fichier"}>
              {q ? "Essayez un autre mot." : type === "liens" ? "Les liens partagés dans les messages de ce canal apparaîtront ici." : "Les fichiers joints aux messages de ce canal apparaîtront ici."}
            </EmptyState>
          ) : (
            <ul className="divide-y divide-line overflow-hidden rounded-lg bg-white shadow-[0_1px_3px_rgba(0,0,0,0.1)]">
              {rows.map((row) => {
                if (row.kind === "link") {
                  const l = row.l;
                  return (
                    <li key={`l-${l.id}`} className="flex items-center gap-3 px-3 py-2.5 sm:px-4">
                      <span className="flex h-[30px] w-[30px] shrink-0 items-center justify-center rounded-md bg-navy-50 text-navy" aria-hidden>
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7" /><path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7" /></svg>
                      </span>
                      <div className="min-w-0 flex-1">
                        <a href={l.url} target="_blank" rel="noopener noreferrer nofollow" className="block truncate text-sm font-semibold hover:text-navy hover:underline">{l.title || l.url}</a>
                        <p className="truncate text-xs text-muted">
                          {l.title && <>{l.url} · </>}
                          {l.message.author.name} · <LocalTime iso={l.createdAt.toISOString()} mode="list" />
                          {" · "}
                          <Link href={`/t/${team.slug}/${channel.slug}/fil/${l.message.parentId ?? l.message.id}#msg-${l.message.id}`} className="text-navy hover:underline">Voir le message</Link>
                        </p>
                      </div>
                    </li>
                  );
                }
                const f = row.f;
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
