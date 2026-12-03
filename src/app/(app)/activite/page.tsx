import Link from "next/link";
import { Suspense } from "react";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { Avatar, EmptyState, PageSkeleton } from "@/components/ui";
import { channelLabel } from "@/components/channel-header";
import { ThreadView } from "@/components/thread-view";
import { LocalTime } from "@/components/client/misc";
import { plainText } from "@/lib/emojis";

export const metadata = { title: "Activité" };

type Kind = "reponse" | "mention" | "reaction";
type Item = {
  key: string;
  kind: Kind;
  at: Date;
  who: { name: string; avatarColor: string };
  text: string;
  threadId: string;
  team: string;
  channel: string;
  emoji?: string;
};

const FILTERS = [
  ["tout", "Tout"],
  ["mentions", "@Mentions"],
  ["reponses", "Réponses"],
  ["reactions", "Réactions"],
] as const;

const SINCE_DAYS = 30;

async function loadActivity(userId: string, userName: string): Promise<Item[]> {
  const since = new Date(Date.now() - SINCE_DAYS * 86400000);
  const teamIds = (await db.membership.findMany({ where: { userId }, select: { teamId: true } })).map((m) => m.teamId);
  const inMyTeams = { channel: { teamId: { in: teamIds } } };
  const loc = { channel: { include: { team: true } }, author: true } as const;

  const [replies, mentions, reactions] = await Promise.all([
    // Réponses des autres dans les fils que j'ai lancés ou auxquels j'ai répondu
    db.message.findMany({
      where: {
        ...inMyTeams,
        createdAt: { gte: since },
        authorId: { not: userId },
        parent: { OR: [{ authorId: userId }, { replies: { some: { authorId: userId } } }] },
      },
      include: loc,
      orderBy: { createdAt: "desc" },
      take: 60,
    }),
    db.message.findMany({
      where: { ...inMyTeams, createdAt: { gte: since }, authorId: { not: userId }, body: { contains: `@${userName}` } },
      include: loc,
      orderBy: { createdAt: "desc" },
      take: 60,
    }),
    db.reaction.findMany({
      where: { createdAt: { gte: since }, userId: { not: userId }, message: { authorId: userId, ...inMyTeams } },
      include: { user: true, message: { include: { channel: { include: { team: true } } } } },
      orderBy: { createdAt: "desc" },
      take: 60,
    }),
  ]);

  const mentionIds = new Set(mentions.map((m) => m.id));
  const items: Item[] = [
    ...mentions.map((m) => ({
      key: `m-${m.id}`,
      kind: "mention" as const,
      at: m.createdAt,
      who: m.author,
      text: m.subject ? `${m.subject} · ${plainText(m.body)}` : plainText(m.body),
      threadId: m.parentId ?? m.id,
      team: m.channel.team.name,
      channel: channelLabel(m.channel),
    })),
    ...replies
      .filter((m) => !mentionIds.has(m.id))
      .map((m) => ({
        key: `r-${m.id}`,
        kind: "reponse" as const,
        at: m.createdAt,
        who: m.author,
        text: m.body || "a partagé un fichier",
        threadId: m.parentId!,
        team: m.channel.team.name,
        channel: channelLabel(m.channel),
      })),
    ...reactions.map((r) => ({
      key: `x-${r.id}`,
      kind: "reaction" as const,
      at: r.createdAt,
      who: r.user,
      text: r.message.subject || r.message.body,
      threadId: r.message.parentId ?? r.message.id,
      team: r.message.channel.team.name,
      channel: channelLabel(r.message.channel),
      emoji: r.emoji,
    })),
  ];
  return items.sort((a, b) => b.at.getTime() - a.at.getTime()).slice(0, 80);
}

function verb(i: Item) {
  const first = i.who.name.split(" ")[0];
  if (i.kind === "mention") return `${first} vous a mentionné`;
  if (i.kind === "reponse") return `${first} a répondu au message`;
  return `${first} a réagi à votre message`;
}

async function Activity({ searchParams }: { searchParams: PageProps<"/activite">["searchParams"] }) {
  const sp = await searchParams;
  const filtre = typeof sp.filtre === "string" ? sp.filtre : "tout";
  const fil = typeof sp.fil === "string" ? sp.fil : null;
  const user = await requireUser();
  const all = await loadActivity(user.id, user.name);
  const items = all.filter((i) =>
    filtre === "mentions" ? i.kind === "mention" : filtre === "reponses" ? i.kind === "reponse" : filtre === "reactions" ? i.kind === "reaction" : true,
  );
  const selected = fil ?? null;
  const href = (f: string, t?: string) => `/activite?filtre=${f}${t ? `&fil=${t}` : ""}`;

  return (
    <div className="flex min-h-0 flex-1">
      <aside className={`${selected ? "hidden md:flex" : "flex"} w-full shrink-0 flex-col border-r border-line bg-panel md:w-[380px]`}>
        <div className="px-4 pb-2 pt-4">
          <h1 className="font-display text-lg font-bold text-navy">Activité</h1>
          <div className="mt-3 flex flex-wrap gap-1.5">
            {FILTERS.map(([v, l]) => (
              <Link
                key={v}
                href={href(v)}
                className={`rounded-full border px-3 py-1 text-xs transition ${filtre === v ? "border-navy bg-navy text-white" : "border-line bg-white hover:bg-paper"}`}
              >
                {l}
              </Link>
            ))}
          </div>
        </div>
        <ul className="scrollbar-thin min-h-0 flex-1 overflow-y-auto px-2 pb-4">
          {items.length === 0 && (
            <li className="p-4"><EmptyState title="Rien de neuf">Les réponses, mentions et réactions des 30 derniers jours apparaîtront ici.</EmptyState></li>
          )}
          {items.map((i) => {
            const active = selected === i.threadId;
            return (
              <li key={i.key}>
                <Link
                  href={href(filtre, i.threadId)}
                  className={`mb-1 flex gap-3 rounded-md border px-3 py-2.5 transition ${active ? "border-navy bg-white shadow-sm" : "border-transparent hover:bg-white"}`}
                >
                  <span className="relative shrink-0">
                    <Avatar name={i.who.name} color={i.who.avatarColor} size={36} />
                    <span className="absolute -bottom-1 -right-1 flex h-4 w-4 items-center justify-center rounded-full bg-white text-[10px] shadow">
                      {i.kind === "reaction" ? i.emoji : i.kind === "mention" ? <span className="font-bold text-coral-700">@</span> : <span className="text-navy">↩</span>}
                    </span>
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-baseline justify-between gap-2">
                      <span className="truncate text-[13px] font-semibold">{verb(i)}</span>
                      <span className="shrink-0 text-[11.5px] text-muted"><LocalTime iso={i.at.toISOString()} mode="list" /></span>
                    </span>
                    <span className="line-clamp-2 text-[13px] text-text/85">{i.text}</span>
                    <span className="block truncate text-[11.5px] uppercase tracking-wide text-muted">{i.team} › <span className="normal-case">{i.channel}</span></span>
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      </aside>
      <section className={`${selected ? "flex" : "hidden md:flex"} min-w-0 flex-1 flex-col`}>
        {selected ? (
          <ThreadView threadId={selected} viewerId={user.id} backHref={href(filtre)} backLabel="Retour à l’activité" />
        ) : (
          <div className="flex flex-1 items-center justify-center p-8">
            <EmptyState title="Sélectionnez une notification">Le fil de discussion s’affichera ici.</EmptyState>
          </div>
        )}
      </section>
    </div>
  );
}

export default function ActivityPage(props: PageProps<"/activite">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Activity searchParams={props.searchParams} />
    </Suspense>
  );
}
