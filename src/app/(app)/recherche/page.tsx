import Link from "next/link";
import { Suspense } from "react";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { conversationTitle } from "@/lib/chat";
import { formatBytes } from "@/lib/utils";
import { Avatar, EmptyState, FileIcon, PageSkeleton } from "@/components/ui";
import { channelLabel } from "@/components/channel-header";
import { LocalTime } from "@/components/client/misc";
import { plainText } from "@/lib/emojis";
import { readableBoardsWhere } from "@/lib/tasks";

export const metadata = { title: "Recherche" };

function Highlight({ text, q }: { text: string; q: string }) {
  const i = text.toLowerCase().indexOf(q.toLowerCase());
  if (i < 0) return <>{text.slice(0, 220)}</>;
  const start = Math.max(0, i - 80);
  return (
    <>
      {start > 0 && "… "}
      {text.slice(start, i)}
      <mark className="rounded bg-coral-50 px-0.5 font-semibold text-coral-700">{text.slice(i, i + q.length)}</mark>
      {text.slice(i + q.length, i + q.length + 140)}
    </>
  );
}

async function Results({ searchParams }: { searchParams: PageProps<"/recherche">["searchParams"] }) {
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q.trim().slice(0, 100) : "";
  const user = await requireUser();
  const teamIds = (await db.membership.findMany({ where: { userId: user.id }, select: { teamId: true } })).map((m) => m.teamId);

  const [messages, files, chats, cards] = q.length < 2
    ? [[], [], [], []]
    : await Promise.all([
        db.message.findMany({
          where: {
            channel: { teamId: { in: teamIds } },
            deletedAt: null,
            NOT: { parent: { is: { deletedAt: { not: null } } } }, // réponses d'une publication supprimée
            OR: [{ body: { contains: q, mode: "insensitive" } }, { subject: { contains: q, mode: "insensitive" } }],
          },
          include: { author: true, channel: { include: { team: true } } },
          orderBy: { createdAt: "desc" },
          take: 50,
        }),
        db.file.findMany({
          where: { teamId: { in: teamIds }, name: { contains: q, mode: "insensitive" } },
          include: { team: true, channel: true, uploader: true },
          orderBy: { createdAt: "desc" },
          take: 30,
        }),
        db.chatMessage.findMany({
          where: { conversation: { members: { some: { userId: user.id } } }, deletedAt: null, body: { contains: q, mode: "insensitive" } },
          include: { author: true, conversation: { include: { members: { include: { user: { select: { id: true, name: true, avatarColor: true } } } } } } },
          orderBy: { createdAt: "desc" },
          take: 30,
        }),
        // Tâches : titre, description, commentaires et éléments de checklist, sur les seuls tableaux visibles.
        db.taskCard.findMany({
          where: {
            board: readableBoardsWhere(user.id),
            trashedAt: null,
            OR: [
              { name: { contains: q, mode: "insensitive" } },
              { description: { contains: q, mode: "insensitive" } },
              { comments: { some: { text: { contains: q, mode: "insensitive" } } } },
              { checklists: { some: { items: { some: { name: { contains: q, mode: "insensitive" } } } } } },
            ],
          },
          include: {
            list: { select: { name: true } },
            board: { select: { name: true, project: { select: { name: true, ownerId: true } } } },
            comments: { where: { text: { contains: q, mode: "insensitive" } }, take: 1, orderBy: { createdAt: "desc" }, select: { text: true } },
            checklists: { select: { items: { where: { name: { contains: q, mode: "insensitive" } }, take: 1, select: { name: true } } } },
          },
          orderBy: { updatedAt: "desc" },
          take: 30,
        }),
      ]);

  return (
    <div className="mx-auto w-full max-w-4xl p-4 sm:p-8">
      <form action="/recherche" className="mb-6 flex gap-2" role="search">
        <label className="sr-only" htmlFor="q">Rechercher</label>
        <input id="q" name="q" defaultValue={q} placeholder="Rechercher des messages, des fichiers et des tâches" className="input" autoFocus={!q} />
        <button className="btn btn-primary">Rechercher</button>
      </form>
      {q.length < 2 ? (
        <EmptyState title="Que cherchez-vous ?">Tapez au moins 2 caractères : un numéro de commande, un client, un nom de fichier…</EmptyState>
      ) : messages.length === 0 && files.length === 0 && chats.length === 0 && cards.length === 0 ? (
        <EmptyState title="Aucun résultat">Rien ne correspond à « {q} » dans vos équipes, vos conversations et vos tâches.</EmptyState>
      ) : (
        <div className="space-y-8">
          {files.length > 0 && (
            <section>
              <h2 className="mb-2 font-display text-base font-semibold text-navy">Fichiers ({files.length})</h2>
              <ul className="card divide-y divide-line">
                {files.map((f) => (
                  <li key={f.id}>
                    <Link href={`/files/${f.id}`} className="flex items-center gap-3 px-4 py-2.5 hover:bg-paper">
                      <FileIcon mime={f.mimeType} name={f.name} size={32} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-semibold"><Highlight text={f.name} q={q} /></span>
                        <span className="block truncate text-xs text-muted">{f.team.name} › {channelLabel(f.channel)} · {f.uploader.name} · {formatBytes(f.size)}</span>
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )}
          {cards.length > 0 && (
            <section>
              <h2 className="mb-2 font-display text-base font-semibold text-navy">Tâches ({cards.length}{cards.length === 30 ? "+" : ""})</h2>
              <ul className="card divide-y divide-line">
                {cards.map((c) => {
                  const where = c.name.toLowerCase().includes(q.toLowerCase())
                    ? null
                    : c.description?.toLowerCase().includes(q.toLowerCase())
                      ? c.description
                      : c.comments[0]?.text ?? c.checklists.flatMap((x) => x.items)[0]?.name ?? null;
                  return (
                    <li key={c.id}>
                      <Link href={`/taches/b/${c.boardId}?carte=${c.id}`} className="flex gap-3 px-4 py-3 hover:bg-paper">
                        <span aria-hidden="true" className="flex h-8 w-8 shrink-0 items-center justify-center rounded bg-navy-50 text-navy">☑</span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-semibold"><Highlight text={c.name} q={q} /></span>
                          {where && <span className="line-clamp-2 text-sm text-text/85"><Highlight text={where} q={q} /></span>}
                          <span className="block truncate text-xs text-muted">{c.archivedAt ? "Archivée · " : ""}Tâches · {c.board.project.ownerId ? "Mes tâches" : c.board.project.name} › {c.board.name} › {c.list.name}</span>
                        </span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </section>
          )}
          {chats.length > 0 && (
            <section>
              <h2 className="mb-2 font-display text-base font-semibold text-navy">Messages ({chats.length})</h2>
              <ul className="card divide-y divide-line">
                {chats.map((m) => (
                  <li key={m.id}>
                    <Link href={`/conversations/${m.conversationId}`} className="flex gap-3 px-4 py-3 hover:bg-paper">
                      <Avatar id={m.author.id} name={m.author.name} color={m.author.avatarColor} size={32} />
                      <span className="min-w-0 flex-1">
                        <span className="flex items-baseline justify-between gap-2">
                          <span className="truncate text-sm font-semibold">{m.author.name}</span>
                          <span className="shrink-0 text-xs text-muted"><LocalTime iso={m.createdAt.toISOString()} mode="list" /></span>
                        </span>
                        <span className="line-clamp-2 text-sm text-text/85"><Highlight text={plainText(m.body)} q={q} /></span>
                        <span className="block truncate text-xs text-muted">Message · {conversationTitle(m.conversation, user.id)}</span>
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )}
          {messages.length > 0 && (
            <section>
              <h2 className="mb-2 font-display text-base font-semibold text-navy">Équipes ({messages.length}{messages.length === 50 ? "+" : ""})</h2>
              <ul className="card divide-y divide-line">
                {messages.map((m) => (
                  <li key={m.id}>
                    <Link href={`/t/${m.channel.team.slug}/${m.channel.slug}/fil/${m.parentId ?? m.id}`} className="flex gap-3 px-4 py-3 hover:bg-paper">
                      <Avatar id={m.author.id} name={m.author.name} color={m.author.avatarColor} size={32} />
                      <span className="min-w-0 flex-1">
                        <span className="flex items-baseline justify-between gap-2">
                          <span className="truncate text-sm font-semibold">{m.author.name}</span>
                          <span className="shrink-0 text-xs text-muted"><LocalTime iso={m.createdAt.toISOString()} mode="list" /></span>
                        </span>
                        {m.subject && <span className="block truncate text-sm font-semibold text-text/90"><Highlight text={m.subject} q={q} /></span>}
                        <span className="line-clamp-2 text-sm text-text/85"><Highlight text={plainText(m.body)} q={q} /></span>
                        <span className="block truncate text-xs text-muted">{m.channel.team.name} › {channelLabel(m.channel)}</span>
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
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
