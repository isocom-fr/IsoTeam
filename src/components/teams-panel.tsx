import Link from "next/link";
import { channelVisibleWhere } from "@/lib/channel-access-rules";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { Skeleton, TeamBadge } from "@/components/ui";
import { IconCompass, IconLock, IconPlus, IconThread } from "@/components/icons";
import { ChannelLink } from "@/components/client/nav";
import { SortableTeams } from "@/components/client/sortable-teams";
import { LocalTime } from "@/components/client/misc";
import { ChannelRowMenu, HiddenChannels, TeamMenu, TeamsFilter } from "@/components/client/channel-sidebar";
import { FlDrafts, FlMention, FlSaved } from "@/components/fluent-icons";
import { channelSidebarState } from "@/lib/channel-state";
import { channelLabel } from "@/components/channel-header";
import { colorEmoji } from "@/lib/emoji";

/*
 * Arborescence « Équipes et canaux » : colonne de gauche sur ordinateur, page Équipes sur téléphone
 * (équipes dépliées avec leurs canaux, comme Teams mobile).
 */

type Row = {
  id: string;
  name: string;
  href: string;
  teamId: string;
  teamName: string;
  teamColor: string;
  at: Date | null | undefined;
  unread: number;
  favorite: boolean;
  hidden: boolean;
  notifLevel: string;
  isOwner: boolean;
  isDefault: boolean;
  teamHref: string;
  private: boolean;
};

/** Ligne d'un canal : nom (gras si non lu), nombre de non-lus, date de dernière activité, menu « … ». */
function ChannelRow({ r, showTeam = false }: { r: Row; showTeam?: boolean }) {
  const bold = r.unread > 0;
  return (
    <div data-row data-filter-text={`${r.name} ${r.teamName}`} className="group/ch flex items-center gap-0.5">
      <ChannelRowMenu
        data={{ channelId: r.id, name: r.name, href: r.href, teamHref: r.teamHref, favorite: r.favorite, hidden: r.hidden, unread: bold, notifLevel: r.notifLevel, isOwner: r.isOwner, isDefault: r.isDefault }}
      >
      <ChannelLink href={r.href} className="min-w-0 flex-1">
        {showTeam && <TeamBadge id={r.teamId} name={r.teamName} color={r.teamColor} size={32} />}
        <span className="min-w-0 flex-1">
          <span className={`flex items-center gap-1 truncate ${bold ? "font-bold text-text" : ""}`}>
            <span className="truncate">{r.name}</span>
            {r.private && <IconLock width={12} height={12} className="shrink-0 text-muted" aria-label="Canal privé" />}
          </span>
          {showTeam && <span className="block truncate text-[11px] font-normal uppercase tracking-wide text-muted">{r.teamName}</span>}
        </span>
        {bold && (
          <span className="shrink-0 rounded-full bg-coral px-1.5 text-[11px] font-bold leading-[18px] text-white" aria-label={`${r.unread} non lus`}>
            {r.unread > 99 ? "99+" : r.unread}
          </span>
        )}
        {r.at && (
          <span className={`shrink-0 text-[11.5px] ${bold ? "font-bold text-text" : "font-normal text-muted"}`}>
            <LocalTime iso={r.at.toISOString()} mode="list" />
          </span>
        )}
      </ChannelLink>
      </ChannelRowMenu>
    </div>
  );
}

export async function TeamsPanel() {
  const user = await requireUser();
  const teams = await db.team.findMany({
    where: { memberships: { some: { userId: user.id } } },
    orderBy: { name: "asc" },
    include: {
      // Canaux privés (lot C6) : seulement ceux dont la personne est membre.
      channels: { where: channelVisibleWhere(user.id), orderBy: [{ isDefault: "desc" }, { name: "asc" }] },
      memberships: { where: { userId: user.id }, select: { hidden: true, role: true, position: true } },
    },
  });
  // Ordre choisi par glisser-déposer (lot H) ; les équipes jamais déplacées suivent, par ordre alphabétique.
  const pos = (t: (typeof teams)[number]) => t.memberships[0]?.position ?? Number.POSITIVE_INFINITY;
  teams.sort((a, b) => pos(a) - pos(b) || a.name.localeCompare(b.name, "fr"));
  const isHidden = (t: (typeof teams)[number]) => Boolean(t.memberships[0]?.hidden);
  // Dernier message de chaque canal visible : une recherche par canal sur l'index (channelId, createdAt), lancée
  // en même temps que l'état de la barre latérale (avant : parcours de tous les messages des équipes).
  const channelIds = teams.flatMap((t) => t.channels.map((c) => c.id));
  const [last, { states, unread }] = await Promise.all([
    channelIds.length
      ? db.$queryRaw<{ id: string; at: Date | null }[]>`
          SELECT c."id", (SELECT m."createdAt" FROM "Message" m WHERE m."channelId" = c."id" AND m."deletedAt" IS NULL ORDER BY m."createdAt" DESC LIMIT 1) AS at
          FROM "Channel" c WHERE c."id" = ANY(${channelIds})`
      : Promise.resolve([] as { id: string; at: Date | null }[]),
    channelSidebarState(user.id, channelIds),
  ]);
  const lastBy = new Map(last.map((l) => [l.id, l.at]));
  const rowsOf = (t: (typeof teams)[number]): Row[] =>
    t.channels.map((c) => {
      const st = states.get(c.id);
      return {
        id: c.id,
        name: channelLabel(c),
        href: `/t/${t.slug}/${c.slug}`,
        teamId: t.id,
        teamName: t.name,
        teamColor: t.color,
        at: lastBy.get(c.id),
        unread: unread.get(c.id) ?? 0,
        favorite: Boolean(st?.favoriteAt),
        hidden: Boolean(st?.hidden),
        notifLevel: st?.notifLevel ?? "mentions",
        isOwner: t.memberships[0]?.role === "OWNER",
        isDefault: c.isDefault,
        teamHref: `/t/${t.slug}`,
        private: c.visibility === "private",
      };
    });
  const favorites = teams
    .flatMap(rowsOf)
    .filter((r) => r.favorite)
    .sort((a, b) => (states.get(a.id)?.favoriteAt?.getTime() ?? 0) - (states.get(b.id)?.favoriteAt?.getTime() ?? 0));

  const teamBlock = (t: (typeof teams)[number]) => (
    <details key={t.id} open data-group className="group/team mb-1">
      {/* Ligne d'équipe plus compacte que les favoris, comme dans Teams (lot H) : icône de 20 px, ligne de 32 px. */}
      <summary className="group/sum flex min-h-8 cursor-pointer list-none items-center gap-2 rounded-md px-2 py-1 hover:bg-black/[0.04] [&::-webkit-details-marker]:hidden">
        <TeamMenu teamId={t.id} href={`/t/${t.slug}`} name={t.name} hidden={isHidden(t)} isOwner={t.memberships[0]?.role === "OWNER"}>
        <span className="w-2 text-[11px] text-muted transition group-open/team:rotate-90">›</span>
        <TeamBadge id={t.id} name={t.name} color={t.color} size={20} />
        {/* Comme dans Teams (lot H) : nom tel que saisi, graisse normale, gras seulement s'il y a du non-lu. */}
        <span className={`min-w-0 flex-1 truncate text-[14px] ${rowsOf(t).some((r) => r.unread > 0 && !r.hidden) ? "font-bold text-text" : "font-normal text-text/90"}`}>{colorEmoji(t.name)}</span>
        {t.visibility === "PRIVATE" && <IconLock width={13} height={13} className="shrink-0 text-muted" />}
        </TeamMenu>
      </summary>
      <div className="ml-[26px] space-y-px">
        {(() => {
          const rows = rowsOf(t);
          const hidden = rows.filter((r) => r.hidden);
          return (
            <>
              {rows
                .filter((r) => !r.hidden)
                .map((r) => (
                  <ChannelRow key={r.id} r={r} />
                ))}
              {hidden.length > 0 && (
                <HiddenChannels count={hidden.length}>
                  {hidden.map((r) => (
                    <ChannelRow key={r.id} r={r} />
                  ))}
                </HiddenChannels>
              )}
            </>
          );
        })()}
      </div>
    </details>
  );

  return (
    <div className="flex h-full flex-col">
      <div className="flex h-14 shrink-0 items-center justify-between px-4">
        <h1 className="screen-title">Équipes</h1>
        <div className="flex items-center gap-0.5">
          <Link prefetch={false} href="/teams?parcourir=1" className="rounded p-1.5 text-muted hover:bg-black/5 hover:text-text" title="Parcourir les équipes" aria-label="Parcourir les équipes">
            <IconCompass width={18} height={18} />
          </Link>
          {user.role === "ADMIN" && (
            <Link prefetch={false} href="/teams/new" className="rounded p-1.5 text-muted hover:bg-black/5 hover:text-text" title="Créer une équipe" aria-label="Créer une équipe">
              <IconPlus width={18} height={18} />
            </Link>
          )}
        </div>
      </div>
      <nav className="scrollbar-thin flex-1 overflow-y-auto px-2 pb-4" aria-label="Équipes et canaux">
        <TeamsFilter>
          <details open className="group/sec mb-2 [[data-filtering]_&]:hidden">
            <summary className="flex cursor-pointer list-none items-center gap-1 px-2 py-1.5 text-[13px] text-muted hover:text-text [&::-webkit-details-marker]:hidden">
              <span className="inline-block transition group-open/sec:rotate-90">›</span> Vues rapides
            </summary>
            <ChannelLink href="/activite?filtre=mentions">
              <FlMention size={18} className="text-muted" /> Mentions
            </ChannelLink>
            <ChannelLink href="/suivies">
              <IconThread width={17} height={17} className="text-muted" /> Discussions suivies
            </ChannelLink>
            <ChannelLink href="/activite?filtre=reponses">
              <IconThread width={17} height={17} className="text-muted" /> Réponses à mes messages
            </ChannelLink>
            <ChannelLink href="/brouillons">
              <FlDrafts size={18} className="text-muted" /> Brouillons
            </ChannelLink>
            {/* Comme dans Teams (lot G) : les éléments enregistrés sont aussi une vue rapide. */}
            <ChannelLink href="/enregistres">
              <FlSaved size={18} className="text-muted" /> Enregistrés
            </ChannelLink>
          </details>

          {favorites.length > 0 && (
            <details open data-group className="group/sec mb-2">
              <summary className="flex cursor-pointer list-none items-center gap-1 px-2 py-1.5 text-[13px] text-muted hover:text-text [&::-webkit-details-marker]:hidden">
                <span className="inline-block transition group-open/sec:rotate-90">›</span> Favoris
              </summary>
              {favorites.map((r) => (
                <ChannelRow key={r.id} r={r} showTeam />
              ))}
            </details>
          )}

          <details open data-group className="group/sec">
            <summary className="flex cursor-pointer list-none items-center gap-1 px-2 py-1.5 text-[13px] text-muted hover:text-text [&::-webkit-details-marker]:hidden">
              <span className="inline-block transition group-open/sec:rotate-90">›</span> Équipes et canaux
            </summary>
            {teams.length === 0 && (
              <p className="px-3 py-2 text-sm text-muted">
                Aucune équipe.{" "}
                <Link prefetch={false} className="text-navy underline" href="/teams">
                  Parcourir les équipes
                </Link>
              </p>
            )}
            <SortableTeams>{teams.filter((t) => !isHidden(t)).map(teamBlock)}</SortableTeams>
          </details>

          {teams.some(isHidden) && (
            <details data-group className="group/sec mt-2">
              <summary className="flex cursor-pointer list-none items-center gap-1 px-2 py-1.5 text-[13px] text-muted hover:text-text [&::-webkit-details-marker]:hidden">
                <span className="inline-block transition group-open/sec:rotate-90">›</span> Équipes masquées ({teams.filter(isHidden).length})
              </summary>
              {teams.filter(isHidden).map(teamBlock)}
            </details>
          )}
        </TeamsFilter>
      </nav>
    </div>
  );
}

export function PanelSkeleton() {
  return (
    <div className="space-y-3 p-4">
      <Skeleton className="h-6 w-24" />
      {[0, 1, 2, 3, 4, 5].map((i) => (
        <Skeleton key={i} className="h-5 w-full" />
      ))}
    </div>
  );
}

