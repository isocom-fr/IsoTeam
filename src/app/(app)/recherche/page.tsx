import Link from "next/link";
import { Suspense } from "react";
import { db } from "@/lib/db";
import { channelVisibleWhere } from "@/lib/channel-access-rules";
import { requireUser } from "@/lib/session";
import { conversationTitle } from "@/lib/chat";
import { formatBytes } from "@/lib/utils";
import { Avatar, EmptyState, FileIcon, PageSkeleton, TeamBadge } from "@/components/ui";
import { channelLabel } from "@/components/channel-header";
import { LocalTime } from "@/components/client/misc";
import { plainText } from "@/lib/emojis";
import { readableBoardsWhere } from "@/lib/tasks";
import { normSearch, searchWords } from "@/lib/search-norm";
import { liveFile } from "@/lib/channel-overview";
import { parisDayStart, parisMidnight } from "@/lib/status";
import { SearchFilters } from "@/components/search-filters";

export const metadata = { title: "Recherche" };

/** Surligne le premier mot trouvé (comparaison sans accents ni majuscules, même longueur de texte). */
function Highlight({ text, words }: { text: string; words: string[] }) {
  const n = normSearch(text);
  const hit = words.map((w) => ({ w, i: n.indexOf(w) })).filter((h) => h.i >= 0).sort((a, b) => a.i - b.i)[0];
  if (!hit || n.length !== text.length) return <>{text.slice(0, 220)}</>;
  const { i, w } = hit;
  const start = Math.max(0, i - 80);
  return (
    <>
      {start > 0 && "… "}
      {text.slice(start, i)}
      <mark className="rounded bg-coral-50 px-0.5 font-semibold text-coral-700">{text.slice(i, i + w.length)}</mark>
      {text.slice(i + w.length, i + w.length + 140)}
    </>
  );
}

/** Résultats par section : 50 de plus à chaque « Plus de résultats ». */
const STEP = 50;
const SECTIONS = ["equipes", "messages", "fichiers", "taches"] as const;
type Section = (typeof SECTIONS)[number];

function MoreLink({ q, shown, section, counts, filters = {} }: { q: string; shown: number; section: Section; counts: Record<Section, number>; filters?: Record<string, string> }) {
  const params = new URLSearchParams({ q, ...filters });
  for (const k of SECTIONS) if (counts[k] !== STEP || k === section) params.set(k, String(k === section ? shown + STEP : counts[k]));
  return (
    <Link href={`/recherche?${params}#${section}`} scroll={false} className="mt-2 block text-center text-sm font-semibold text-navy hover:underline">
      Plus de résultats
    </Link>
  );
}

async function Results({ searchParams }: { searchParams: PageProps<"/recherche">["searchParams"] }) {
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q.trim().slice(0, 100) : "";
  const user = await requireUser();
  // Filtres (lot C4), cumulables et visibles dans l'adresse : de, dans, date (jour, 7, 30, plage + du / au), pj, mention.
  const str = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string) : "");
  const f = { de: str("de"), dans: str("dans"), date: str("date"), du: str("du"), au: str("au"), pj: str("pj") === "1", mention: str("mention") === "1" };
  const filters: Record<string, string> = Object.fromEntries(
    Object.entries({ de: f.de, dans: f.dans, date: f.date, du: f.du, au: f.au, pj: f.pj ? "1" : "", mention: f.mention ? "1" : "" }).filter(([, v]) => v),
  );
  const [dansType, dansId] = f.dans.includes(":") ? (f.dans.split(":", 2) as [string, string]) : ["", ""];
  const dayMs = 86400_000;
  const now = new Date();
  const parisToday = parisMidnight(now, 0);
  const fromDate =
    f.date === "jour" ? parisToday
    : f.date === "7" ? new Date(now.getTime() - 7 * dayMs)
    : f.date === "30" ? new Date(now.getTime() - 30 * dayMs)
    : f.date === "plage" && f.du ? parisDayStart(f.du)
    : null;
  // Bornes d'une plage en heure de Paris (audit du 23/12/2026).
  const toDate = f.date === "plage" && f.au ? parisDayStart(f.au, 1) : null;
  const dateWhere = fromDate || toDate ? { createdAt: { ...(fromDate && !Number.isNaN(fromDate.getTime()) ? { gte: fromDate } : {}), ...(toDate && !Number.isNaN(toDate.getTime()) ? { lt: toDate } : {}) } } : {};
  const mentionWhere = f.mention ? { searchText: { contains: normSearch(`@${user.name}`) } } : {};
  // Sections exclues par les filtres (« Dans » une conversation : pas de canaux ; une équipe ou un canal : pas de conversations).
  const skipChannels = dansType === "v";
  const skipChats = dansType === "t" || dansType === "c";
  const skipFiles = dansType === "v" || f.mention;
  // Onglets (lot D4) : Tout / Messages / Fichiers / Personnes / Canaux / Tâches ; chaque onglet ne charge que ce qu'il montre.
  const TABS = [["tout", "Tout"], ["messages", "Messages"], ["fichiers", "Fichiers"], ["personnes", "Personnes"], ["canaux", "Canaux"], ["taches", "Tâches"]] as const;
  type Tab = (typeof TABS)[number][0];
  const tab: Tab = TABS.some(([t]) => t === sp.onglet) ? (sp.onglet as Tab) : "tout";
  const wants = (t: Tab) => tab === "tout" || tab === t;
  const skipTasks = !!(f.de || f.dans || f.pj || f.mention) || !wants("taches");
  const words = searchWords(q);
  const counts = Object.fromEntries(
    SECTIONS.map((k) => [k, Math.min(1000, Math.max(STEP, Number(typeof sp[k] === "string" ? sp[k] : STEP) || STEP))]),
  ) as Record<Section, number>;
  // Tous les mots doivent être présents (n'importe quel ordre), sans accents ni majuscules : colonnes searchText générées par Postgres.
  const all = (field = "searchText") => words.map((w) => ({ [field]: { contains: w } }));
  // Équipes et historique partagé à l'ajout (lot C3 : dans ces conversations, rien avant la date d'arrivée), lus ensemble.
  const [teamIds, limited] = await Promise.all([
    db.membership.findMany({ where: { userId: user.id }, select: { teamId: true } }).then((r) => r.map((m) => m.teamId)),
    db.conversationMember.findMany({ where: { userId: user.id, historyFrom: { not: null } }, select: { conversationId: true, historyFrom: true } }),
  ]);
  const chatScope = {
    OR: [
      { conversation: { members: { some: { userId: user.id, historyFrom: null } } } },
      ...limited.map((m) => ({ conversationId: m.conversationId, createdAt: { gte: m.historyFrom! } })),
    ],
  };

  const tabHref = (t: Tab) => `/recherche?${new URLSearchParams({ q, ...Object.fromEntries(Object.entries(filters).filter(([k]) => k !== "onglet")), ...(t !== "tout" ? { onglet: t } : {}) })}`;
  // L'onglet suit la recherche (nouvelle recherche, « Plus de résultats »).
  if (tab !== "tout") filters.onglet = tab;
  const personFilter = { active: true, AND: words.map((w) => ({ OR: [{ name: { contains: w, mode: "insensitive" as const } }, { email: { contains: w, mode: "insensitive" as const } }, { title: { contains: w, mode: "insensitive" as const } }, { department: { contains: w, mode: "insensitive" as const } }] })) };
  const none = q.length < 2 || words.length === 0;
  // Personnes et canaux, puis messages, fichiers et cartes : les deux groupes partent en même temps (audit React du 23/12/2026).
  const peopleP = none
    ? null
    : Promise.all([
        wants("personnes") && !f.dans ? db.user.findMany({ where: personFilter, select: { id: true, name: true, title: true, department: true, avatarColor: true }, orderBy: { name: "asc" }, take: tab === "tout" ? 6 : 50 }) : Promise.resolve([]),
        wants("canaux") && !f.de ? db.channel.findMany({
          where: { team: { OR: [{ id: { in: teamIds } }, { visibility: "PUBLIC" }] }, ...channelVisibleWhere(user.id), AND: words.map((w) => ({ OR: [{ name: { contains: w, mode: "insensitive" as const } }, { description: { contains: w, mode: "insensitive" as const } }, { team: { name: { contains: w, mode: "insensitive" as const } } }] })) },
          select: { id: true, name: true, slug: true, isDefault: true, description: true, team: { select: { id: true, name: true, slug: true, color: true } } },
          orderBy: { name: "asc" },
          take: tab === "tout" ? 6 : 50,
        }) : Promise.resolve([]),
      ]);
  const resultsP = none
    ? null
    : Promise.all([
        skipChannels || !wants("messages") ? Promise.resolve([]) : db.message.findMany({
          where: {
            channel: { teamId: { in: dansType === "t" && teamIds.includes(dansId) ? [dansId] : teamIds }, ...channelVisibleWhere(user.id) },
            ...(dansType === "c" ? { channelId: dansId } : {}),
            ...(f.de ? { authorId: f.de } : {}),
            ...(f.pj ? { files: { some: {} } } : {}),
            ...dateWhere,
            ...mentionWhere,
            deletedAt: null,
            kind: { not: "deleted" },
            NOT: { parent: { is: { deletedAt: { not: null } } } }, // réponses d'une publication supprimée
            AND: all(),
          },
          include: { author: true, channel: { include: { team: true } } },
          orderBy: [{ createdAt: "desc" }, { id: "desc" }],
          take: counts.equipes + 1,
        }),
        skipFiles || !wants("fichiers") ? Promise.resolve([]) : db.file.findMany({
          where: {
            teamId: { in: dansType === "t" && teamIds.includes(dansId) ? [dansId] : teamIds },
            channel: channelVisibleWhere(user.id),
            ...(dansType === "c" ? { channelId: dansId } : {}),
            ...(f.de ? { uploaderId: f.de } : {}),
            ...liveFile,
            ...dateWhere,
            AND: all(),
          },
          include: { team: true, channel: true, uploader: true },
          orderBy: [{ createdAt: "desc" }, { id: "desc" }],
          take: counts.fichiers + 1,
        }),
        skipChats || !wants("messages") ? Promise.resolve([]) : db.chatMessage.findMany({
          where: {
            ...chatScope,
            deletedAt: null,
            kind: "message",
            ...(dansType === "v" ? { conversationId: dansId } : {}),
            ...(f.de ? { authorId: f.de } : {}),
            ...(f.pj ? { files: { some: {} } } : {}),
            ...dateWhere,
            ...mentionWhere,
            AND: all(),
          },
          include: { author: true, conversation: { include: { members: { include: { user: { select: { id: true, name: true, avatarColor: true } } } } } } },
          orderBy: [{ createdAt: "desc" }, { id: "desc" }],
          take: counts.messages + 1,
        }),
        // Tâches : titre et description, commentaires, éléments de checklist ; seulement les tableaux visibles.
        skipTasks ? Promise.resolve([]) : db.taskCard.findMany({
          where: {
            board: readableBoardsWhere(user.id),
            ...(fromDate || toDate ? { updatedAt: dateWhere.createdAt } : {}),
            trashedAt: null,
            AND: words.map((w) => ({
              OR: [
                { searchText: { contains: w } },
                { comments: { some: { searchText: { contains: w } } } },
                { checklists: { some: { items: { some: { searchText: { contains: w } } } } } },
              ],
            })),
          },
          include: {
            list: { select: { name: true } },
            board: { select: { name: true, project: { select: { name: true, ownerId: true } } } },
            comments: { where: { searchText: { contains: words[0] ?? "" } }, take: 1, orderBy: { createdAt: "desc" }, select: { text: true } },
            checklists: { select: { items: { where: { searchText: { contains: words[0] ?? "" } }, take: 1, select: { name: true } } } },
          },
          orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
          take: counts.taches + 1,
        }),
      ]);
  const [pc, rs] = await Promise.all([peopleP, resultsP]);
  const [people, channels] = pc ?? [[], []];
  const [messages, files, chats, cards] = rs ?? [[], [], [], []];
  const more = { equipes: messages.length > counts.equipes, fichiers: files.length > counts.fichiers, messages: chats.length > counts.messages, taches: cards.length > counts.taches };
  const msgs = messages.slice(0, counts.equipes);
  const fils = files.slice(0, counts.fichiers);
  const chs = chats.slice(0, counts.messages);
  const cds = cards.slice(0, counts.taches);
  const label = (n: number, m: boolean) => `${n}${m ? "+" : ""}`;

  return (
    <div className="mx-auto w-full max-w-4xl p-4 sm:p-8">
      <form action="/recherche" className="mb-6 flex gap-2" role="search">
        <label className="sr-only" htmlFor="q">Rechercher</label>
        <input id="q" name="q" defaultValue={q} placeholder="Rechercher des messages, des fichiers et des tâches" className="input" autoFocus={!q} />
        {Object.entries(filters).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
        <button className="btn btn-primary">Rechercher</button>
      </form>
      {q.length >= 2 && (
        <nav className="mb-3 flex gap-4 overflow-x-auto border-b border-line text-sm" aria-label="Type de résultats">
          {TABS.map(([t, l]) => (
            <Link key={t} href={tabHref(t)} aria-current={tab === t ? "page" : undefined} className={`-mb-px shrink-0 border-b-2 py-2 ${tab === t ? "border-navy font-semibold text-navy" : "border-transparent text-muted hover:text-text"}`}>
              {l}
            </Link>
          ))}
        </nav>
      )}
      <SearchFilters userId={user.id} q={q} f={f} />
      {q.length < 2 ? (
        <EmptyState title="Que cherchez-vous ?">Tapez au moins 2 caractères : un numéro de commande, un client, un nom de fichier…</EmptyState>
      ) : msgs.length === 0 && fils.length === 0 && chs.length === 0 && cds.length === 0 && people.length === 0 && channels.length === 0 ? (
        <EmptyState title="Aucun résultat">Rien ne correspond à « {q} » dans vos équipes, vos conversations et vos tâches.</EmptyState>
      ) : (
        <div className="space-y-8">
          {people.length > 0 && (
            <section id="personnes">
              <h2 className="mb-2 flex items-baseline justify-between font-display text-base font-semibold text-navy">
                Personnes ({people.length})
                {tab === "tout" && people.length >= 6 && <Link href={tabHref("personnes")} className="text-xs font-semibold text-navy hover:underline">Tout afficher</Link>}
              </h2>
              <ul className="card grid divide-line sm:grid-cols-2">
                {people.map((p) => (
                  <li key={p.id} className="flex items-center gap-3 px-4 py-2.5">
                    <Avatar id={p.id} name={p.name} color={p.avatarColor} size={36} card />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold"><Highlight text={p.name} words={words} /></span>
                      <span className="block truncate text-xs text-muted">{[p.title, p.department].filter(Boolean).join(" · ")}</span>
                    </span>
                    <Link href={`/conversations/new?avec=${p.id}`} className="shrink-0 text-xs font-semibold text-navy hover:underline">Conversation</Link>
                  </li>
                ))}
              </ul>
            </section>
          )}
          {channels.length > 0 && (
            <section id="canaux">
              <h2 className="mb-2 flex items-baseline justify-between font-display text-base font-semibold text-navy">
                Canaux ({channels.length})
                {tab === "tout" && channels.length >= 6 && <Link href={tabHref("canaux")} className="text-xs font-semibold text-navy hover:underline">Tout afficher</Link>}
              </h2>
              <ul className="card divide-y divide-line">
                {channels.map((c) => (
                  <li key={c.id}>
                    <Link href={`/t/${c.team.slug}/${c.slug}`} className="flex items-center gap-3 px-4 py-2.5 hover:bg-paper">
                      <TeamBadge id={c.team.id} name={c.team.name} color={c.team.color} size={28} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-semibold"><Highlight text={channelLabel(c)} words={words} /></span>
                        <span className="block truncate text-xs text-muted">{c.team.name}{c.description ? ` · ${c.description}` : ""}</span>
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )}
          {fils.length > 0 && (
            <section id="fichiers">
              <h2 className="mb-2 font-display text-base font-semibold text-navy">Fichiers ({label(fils.length, more.fichiers)})</h2>
              <ul className="card divide-y divide-line">
                {fils.map((f) => (
                  <li key={f.id}>
                    <Link href={`/files/${f.id}`} className="flex items-center gap-3 px-4 py-2.5 hover:bg-paper">
                      <FileIcon mime={f.mimeType} name={f.name} size={32} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-semibold"><Highlight text={f.name} words={words} /></span>
                        <span className="block truncate text-xs text-muted">{f.team.name} › {channelLabel(f.channel)} · {f.uploader.name} · {formatBytes(f.size)}</span>
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
              {more.fichiers && <MoreLink q={q} shown={fils.length} section="fichiers" counts={counts} filters={filters} />}
            </section>
          )}
          {cds.length > 0 && (
            <section id="taches">
              <h2 className="mb-2 font-display text-base font-semibold text-navy">Tâches ({label(cds.length, more.taches)})</h2>
              <ul className="card divide-y divide-line">
                {cds.map((c) => {
                  const where = words.some((w) => normSearch(c.name).includes(w))
                    ? null
                    : c.description && words.some((w) => normSearch(c.description!).includes(w))
                      ? c.description
                      : c.comments[0]?.text ?? c.checklists.flatMap((x) => x.items)[0]?.name ?? null;
                  return (
                    <li key={c.id}>
                      <Link href={`/taches/b/${c.boardId}?carte=${c.id}`} className="flex gap-3 px-4 py-3 hover:bg-paper">
                        <span aria-hidden="true" className="flex h-8 w-8 shrink-0 items-center justify-center rounded bg-navy-50 text-navy">☑</span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-semibold"><Highlight text={c.name} words={words} /></span>
                          {where && <span className="line-clamp-2 text-sm text-text/85"><Highlight text={where} words={words} /></span>}
                          <span className="block truncate text-xs text-muted">{c.archivedAt ? "Archivée · " : ""}Tâches · {c.board.project.ownerId ? "Mes tâches" : c.board.project.name} › {c.board.name} › {c.list.name}</span>
                        </span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
              {more.taches && <MoreLink q={q} shown={cds.length} section="taches" counts={counts} filters={filters} />}
            </section>
          )}
          {chs.length > 0 && (
            <section id="messages">
              <h2 className="mb-2 font-display text-base font-semibold text-navy">Messages ({label(chs.length, more.messages)})</h2>
              <ul className="card divide-y divide-line">
                {chs.map((m) => (
                  <li key={m.id}>
                    <Link href={`/conversations/${m.conversationId}?m=${m.id}`} className="flex gap-3 px-4 py-3 hover:bg-paper">
                      <Avatar id={m.author.id} name={m.author.name} color={m.author.avatarColor} size={32} />
                      <span className="min-w-0 flex-1">
                        <span className="flex items-baseline justify-between gap-2">
                          <span className="truncate text-sm font-semibold">{m.author.name}</span>
                          <span className="shrink-0 text-xs text-muted"><LocalTime iso={m.createdAt.toISOString()} mode="list" /></span>
                        </span>
                        <span className="line-clamp-2 text-sm text-text/85"><Highlight text={plainText(m.body)} words={words} /></span>
                        <span className="block truncate text-xs text-muted">Message · {conversationTitle(m.conversation, user.id)}</span>
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
              {more.messages && <MoreLink q={q} shown={chs.length} section="messages" counts={counts} filters={filters} />}
            </section>
          )}
          {msgs.length > 0 && (
            <section id="equipes">
              <h2 className="mb-2 font-display text-base font-semibold text-navy">Équipes ({label(msgs.length, more.equipes)})</h2>
              <ul className="card divide-y divide-line">
                {msgs.map((m) => (
                  <li key={m.id}>
                    <Link href={`/t/${m.channel.team.slug}/${m.channel.slug}/fil/${m.parentId ?? m.id}#msg-${m.id}`} className="flex gap-3 px-4 py-3 hover:bg-paper">
                      <Avatar id={m.author.id} name={m.author.name} color={m.author.avatarColor} size={32} />
                      <span className="min-w-0 flex-1">
                        <span className="flex items-baseline justify-between gap-2">
                          <span className="truncate text-sm font-semibold">{m.author.name}</span>
                          <span className="shrink-0 text-xs text-muted"><LocalTime iso={m.createdAt.toISOString()} mode="list" /></span>
                        </span>
                        {m.subject && <span className="block truncate text-sm font-semibold text-text/90"><Highlight text={m.subject} words={words} /></span>}
                        <span className="line-clamp-2 text-sm text-text/85"><Highlight text={plainText(m.body)} words={words} /></span>
                        <span className="block truncate text-xs text-muted">{m.channel.team.name} › {channelLabel(m.channel)}</span>
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
              {more.equipes && <MoreLink q={q} shown={msgs.length} section="equipes" counts={counts} filters={filters} />}
            </section>
          )}
        </div>
      )}
    </div>
  );
}

export default function SearchPage(props: PageProps<"/recherche">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Results searchParams={props.searchParams} />
    </Suspense>
  );
}
