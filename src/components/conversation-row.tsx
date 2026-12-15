import { ConvAvatar } from "@/components/conv-avatar";
import { DraftPreview } from "@/components/client/conversation-tools";
import { ConversationRowMenu } from "@/components/client/chat";
import { ChannelLink } from "@/components/client/nav";
import { LocalTime } from "@/components/client/misc";

/** Ligne de la liste des conversations, en données simples : rendue par le serveur (première page) ou par le navigateur (pages suivantes). */
export type ConversationRowData = {
  id: string;
  title: string;
  isGroup: boolean;
  others: { id?: string; name: string; avatarColor: string }[];
  photoId: string | null;
  preview: string;
  lastMessageAt: string;
  unread: number;
  pinned: boolean;
  muted: boolean;
};

export function ConversationRow({ c }: { c: ConversationRowData }) {
  const unread = c.unread > 0;
  return (
    <li data-unread={unread || undefined} className="group/row relative">
      <ChannelLink href={`/conversations/${c.id}`} className="!items-start !gap-3 !py-2 pr-8">
        <ConvAvatar isGroup={c.isGroup} others={c.others} photoId={c.photoId} />
        <span className="min-w-0 flex-1">
          <span className="flex items-baseline gap-2">
            <span className={`min-w-0 flex-1 truncate ${unread ? "font-bold" : ""}`}>{c.title}</span>
            <span className="shrink-0 text-[11.5px] font-normal text-muted"><LocalTime iso={c.lastMessageAt} mode="list" /></span>
          </span>
          <span className="flex items-center gap-2">
            <DraftPreview conversationId={c.id}>
              <span className={`min-w-0 flex-1 truncate text-[12.5px] ${unread ? "font-semibold text-text" : "font-normal text-muted"}`}>{c.preview}</span>
            </DraftPreview>
            {unread && <span className="shrink-0 rounded-full bg-coral px-1.5 text-[11px] font-bold text-white" aria-label={`${c.unread} non lus`}>{c.unread}</span>}
          </span>
        </span>
      </ChannelLink>
      <div className="absolute right-1 top-1.5 opacity-100 sm:opacity-0 sm:group-hover/row:opacity-100 sm:focus-within:opacity-100 [&:has([aria-expanded=true])]:opacity-100">
        <ConversationRowMenu conversationId={c.id} unread={unread} pinned={c.pinned} muted={c.muted} />
      </div>
    </li>
  );
}

export const SectionTitle = ({ children, first = false }: { children: React.ReactNode; first?: boolean }) => (
  <li aria-hidden className={`px-2 pb-1 text-[11px] font-semibold uppercase tracking-wide text-muted ${first ? "pt-2" : "pt-3"}`}>{children}</li>
);
