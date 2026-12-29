import { Avatar, FileChip } from "@/components/ui";
import { RichBody } from "@/components/rich-body";
import { FoldLong } from "@/components/client/misc";
import { DeletedNotice, EditableMessage } from "@/components/client/message-actions";
import { LocalTime } from "@/components/client/misc";
import { Reactions, type ReactionSummary } from "@/components/client/reactions";
import { editSource } from "@/lib/rich";
import { ProfileCardTrigger } from "@/components/client/presence";
import { bannerColor } from "@/lib/announce";
import { AckBox, type AckView } from "@/components/client/ack";
import { PollCard } from "@/components/client/poll";
import { pollInclude, pollView } from "@/lib/poll-view";
import type { AckSummary } from "@/lib/acks";

export type MessageData = {
  id: string;
  subject?: string | null;
  body: string;
  html: string | null;
  important: boolean;
  pinnedAt: Date | null;
  deletedAt: Date | null;
  createdAt: Date;
  editedAt: Date | null;
  movedFrom?: string | null;
  authorId: string;
  parentId: string | null;
  author: { id?: string; name: string; avatarColor: string };
  files: { id: string; name: string; mimeType: string; size: number }[];
  reactions: { emoji: string; userId: string; user: { name: string } }[];
  saved: { id: string }[];
  /** « Ne plus suivre la conversation » (publication racine, pour la personne qui regarde) */
  threadMutes?: { userId: string }[];
  /** « Suivre la conversation » demandé explicitement (lot F) */
  threadFollows?: { userId: string }[];
  /** La personne qui regarde a répondu dans ce fil (suivi automatique) */
  viewerReplied?: boolean;
  /** Annonce (lot C3) */
  kind?: string;
  headline?: string | null;
  subheadline?: string | null;
  bannerColor?: string | null;
  bannerFileId?: string | null;
  crossPostId?: string | null;
  ackRequired?: boolean;
  poll?: Parameters<typeof pollView>[0] | null;
};

/** Résumé serveur → données du bloc « À lire et confirmer » (dates en texte pour le composant client). */
export function ackView(s: AckSummary | undefined, authorId: string, viewerId: string): AckView | undefined {
  if (!s) return undefined;
  return { total: s.total, done: s.done, mine: s.mine, isAuthor: authorId === viewerId, confirmed: s.confirmed?.map((c) => ({ ...c, at: c.at.toISOString() })), pending: s.pending };
}

/** Prisma include commun pour afficher un message (avec « enregistré » pour la personne qui regarde). */
export function messageInclude(viewerId: string) {
  return {
    author: true,
    files: true,
    reactions: { include: { user: { select: { name: true } } }, orderBy: { createdAt: "asc" as const } },
    saved: { where: { userId: viewerId }, select: { id: true } },
    threadMutes: { where: { userId: viewerId }, select: { userId: true } },
    threadFollows: { where: { userId: viewerId }, select: { userId: true } },
    poll: { include: pollInclude },
  };
}

/** Messages visibles : non supprimés, ou supprimés par la personne qui regarde (pour pouvoir annuler). */
export const visibleTo = (viewerId: string) => ({ OR: [{ deletedAt: null }, { deletedById: viewerId }] });

export function summarize(reactions: MessageData["reactions"], viewerId: string): ReactionSummary[] {
  const map = new Map<string, ReactionSummary>();
  for (const r of reactions) {
    const s = map.get(r.emoji) ?? { emoji: r.emoji, count: 0, mine: false, names: [] };
    s.count++;
    s.names.push(r.userId === viewerId ? "Vous" : r.user.name);
    if (r.userId === viewerId) s.mine = true;
    map.set(r.emoji, s);
  }
  return [...map.values()];
}

export function MessageItem({
  m,
  viewerId,
  isOwner,
  isMember,
  names,
  mentions,
  variant = "reply",
  alsoIn = [],
  viewerName,
  ack,
}: {
  ack?: AckView;
  m: MessageData;
  viewerId: string;
  isOwner: boolean;
  isMember: boolean;
  names: string[];
  mentions?: import("@/components/client/rich-editor").MentionItem[];
  variant?: "root" | "reply";
  /** Publication dans plusieurs canaux : noms des autres canaux où elle figure. */
  alsoIn?: string[];
  /** Nom de la personne qui lit : pastille @ quand la publication la mentionne (lot D4). */
  viewerName?: string;
}) {
  const root = variant === "root";
  if (m.deletedAt)
    return (
      <div id={`msg-${m.id}`} className={root ? "px-4 py-4 sm:px-5" : "px-4 py-2.5 sm:px-5"}>
        <DeletedNotice id={m.id} kind="message" deletedAt={m.deletedAt.toISOString()} label={root ? "Vous avez supprimé cette publication. Les réponses de vos collègues restent." : "Vous avez supprimé ce message."} />
      </div>
    );
  // Publication effacée dont le fil est gardé pour ses réponses (voir lib/deletion) : ni menu, ni réaction.
  if (m.kind === "deleted")
    return (
      <div id={`msg-${m.id}`} className="px-4 py-4 text-[13px] italic text-muted sm:px-5">
        {m.body} <span className="not-italic">({m.author.name}, <LocalTime iso={m.createdAt.toISOString()} />)</span>
      </div>
    );
  const src = m.authorId === viewerId ? editSource(m) : null;
  const announcement = root && m.kind === "announcement" && m.headline;
  const body = (m.body ?? "").toLowerCase();
  const mentionsMe = root && !!viewerName && m.authorId !== viewerId && (body.includes(`@${viewerName.toLowerCase()}`) || /@(canal|équipe|equipe)\b/.test(body));
  return (
    <>
    {announcement && (
      // Annonce : titre en grand dans un bandeau coloré (charte) ou sur l'image choisie, en tête de la carte.
      <div
        className="relative overflow-hidden rounded-t-lg px-5 py-6 text-white"
        style={{ background: m.bannerFileId ? `center / cover no-repeat url(/api/files/${m.bannerFileId})` : bannerColor(m.bannerColor) }}
      >
        {m.bannerFileId && <span className="absolute inset-0 bg-black/35" aria-hidden />}
        <p className="relative text-[11px] font-semibold uppercase tracking-wide text-white/80">Annonce</p>
        <h2 className="relative font-display text-2xl font-bold leading-tight">{m.headline}</h2>
        {m.subheadline && <p className="relative mt-1 text-sm text-white/90">{m.subheadline}</p>}
      </div>
    )}
    <div id={`msg-${m.id}`} data-thread-id={m.parentId ?? m.id} data-own={m.authorId === viewerId ? m.id : undefined} className={`msg-row group/msg relative flex scroll-mt-24 gap-3 ${root ? "px-4 pb-3 pt-4 sm:px-5" : "px-4 py-2.5 sm:px-5"} ${m.important ? "border-l-4 border-red-600" : ""}`}>
      {mentionsMe && (
        <span className="absolute right-3 top-3 flex h-5 w-5 items-center justify-center rounded-full bg-coral text-[11px] font-bold text-white sm:right-24" title="Vous êtes mentionné" aria-label="Vous êtes mentionné">@</span>
      )}
      <span className="msg-av shrink-0"><Avatar id={m.author.id} name={m.author.name} color={m.author.avatarColor} size={root ? 32 : 28} card /></span>
      <EditableMessage
        id={m.id}
        source={src}
        mentions={mentions}
        subject={root ? m.subject ?? null : undefined}
        canEdit={isMember && m.authorId === viewerId && !m.poll}
        canDelete={isMember && (m.authorId === viewerId || isOwner)}
        hasCopies={root && !!m.crossPostId && m.authorId === viewerId}
        canPin={root && isMember}
        pinned={!!m.pinnedAt}
        saved={m.saved.length > 0}
        canReact={isMember}
        text={m.body}
        mine={m.authorId === viewerId}
        followable={root && isMember}
        // Suivi : demandé explicitement, ou automatique (ma publication, ou j'y ai répondu), sauf « Ne plus suivre ».
        following={!m.threadMutes?.length && (!!m.threadFollows?.length || m.authorId === viewerId || !!m.viewerReplied)}
        author={m.author.name}
        date={m.createdAt.toISOString()}
        meta={
          <p className="flex flex-wrap items-baseline gap-x-2 text-[13px]">
            {m.author.id ? <ProfileCardTrigger id={m.author.id} inline>{m.author.name}</ProfileCardTrigger> : <span className="font-semibold">{m.author.name}</span>}
            <span className="text-xs text-muted"><LocalTime iso={m.createdAt.toISOString()} /></span>
            {m.editedAt && <span className="text-xs text-muted">Modifié</span>}
            {m.pinnedAt && <span className="text-xs text-muted" title="Épinglé en haut du canal">📌 Épinglé</span>}
            {m.saved.length > 0 && <span className="text-xs text-muted" title="Dans vos éléments enregistrés">🔖 Enregistré</span>}
            {root && alsoIn.length > 0 && (
              <span className="rounded bg-navy-50 px-1.5 py-px text-[11px] text-navy" title="Copies séparées : chaque canal a ses propres réponses">
                Publié aussi dans {alsoIn.join(", ")}
              </span>
            )}
            {root && m.movedFrom && (
              <span className="rounded bg-navy-50 px-1.5 py-px text-[11px] text-navy" title="Publication déplacée lors d’une fusion de canaux">
                Déplacé depuis « {m.movedFrom} »
              </span>
            )}
          </p>
        }
      >
        {m.important && <p className="mt-0.5 text-[11px] font-bold uppercase tracking-wide text-red-700">Important !</p>}
        {root && m.subject && <h2 className="mb-1.5 mt-1 font-display text-[17px] font-semibold leading-snug text-text">{m.subject}</h2>}
        {m.poll ? <PollCard poll={pollView(m.poll, viewerId)} canVote={isMember} /> : m.body && (root ? <FoldLong lines={8}><RichBody body={m.body} html={m.html} names={names} /></FoldLong> : <RichBody body={m.body} html={m.html} names={names} />)}
        {m.files.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-2">
            {m.files.map((f) => <FileChip key={f.id} file={f} />)}
          </div>
        )}
        {root && ack && <AckBox messageId={m.id} ack={ack} canConfirm={isMember} />}
        <Reactions messageId={m.id} reactions={summarize(m.reactions, viewerId)} canReact={isMember} />
      </EditableMessage>
    </div>
    </>
  );
}
