import { Avatar, FileChip, MessageBody } from "@/components/ui";
import { EditableMessage } from "@/components/client/message-actions";
import { LocalTime } from "@/components/client/misc";
import { Reactions, type ReactionSummary } from "@/components/client/reactions";

export type MessageData = {
  id: string;
  subject?: string | null;
  body: string;
  createdAt: Date;
  editedAt: Date | null;
  movedFrom?: string | null;
  authorId: string;
  parentId: string | null;
  author: { name: string; avatarColor: string };
  files: { id: string; name: string; mimeType: string; size: number }[];
  reactions: { emoji: string; userId: string; user: { name: string } }[];
};

/** Prisma include commun pour afficher un message. */
export const messageInclude = {
  author: true,
  files: true,
  reactions: { include: { user: { select: { name: true } } }, orderBy: { createdAt: "asc" as const } },
};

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
  variant = "reply",
}: {
  m: MessageData;
  viewerId: string;
  isOwner: boolean;
  isMember: boolean;
  names: string[];
  variant?: "root" | "reply";
}) {
  const root = variant === "root";
  return (
    <div className={`group/msg flex gap-3 ${root ? "px-4 pb-3 pt-4 sm:px-5" : "px-4 py-2.5 sm:px-5"}`}>
      <Avatar name={m.author.name} color={m.author.avatarColor} size={root ? 32 : 28} />
      <EditableMessage
        id={m.id}
        body={m.body}
        subject={root ? m.subject ?? null : undefined}
        canEdit={m.authorId === viewerId}
        canDelete={m.authorId === viewerId || isOwner}
        meta={
          <p className="flex flex-wrap items-baseline gap-x-2 text-[13px]">
            <span className="font-semibold">{m.author.name}</span>
            <span className="text-xs text-muted"><LocalTime iso={m.createdAt.toISOString()} /></span>
            {m.editedAt && <span className="text-xs text-muted">Modifié</span>}
            {root && m.movedFrom && (
              <span className="rounded bg-navy-50 px-1.5 py-px text-[11px] text-navy" title="Publication déplacée lors d’une fusion de canaux">
                Déplacé depuis « {m.movedFrom} »
              </span>
            )}
          </p>
        }
      >
        {root && m.subject && <h2 className="mb-1.5 mt-1 font-display text-[17px] font-semibold leading-snug text-text">{m.subject}</h2>}
        {m.body && <MessageBody text={m.body} names={names} />}
        {m.files.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-2">
            {m.files.map((f) => <FileChip key={f.id} file={f} />)}
          </div>
        )}
        <Reactions messageId={m.id} reactions={summarize(m.reactions, viewerId)} canReact={isMember} />
      </EditableMessage>
    </div>
  );
}
