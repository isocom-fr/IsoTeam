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
  /** Non lu qui me mentionne */
  mention: boolean;
  pinned: boolean;
  muted: boolean;
  sectionId: string | null;
  names: string;
  /** Propositions d'un agent IA en attente (lot E3) */
  proposals?: number;
};

/** preview : aperçu du dernier message (réglage « Afficher l'aperçu des messages dans la liste »). */
export function ConversationRow({ c, preview = true }: { c: ConversationRowData; preview?: boolean }) {
  const unread = c.unread > 0;
  const badge = unread && (
    <span className="shrink-0 rounded-full bg-coral px-1.5 text-[11px] font-bold text-white" aria-label={`${c.unread} non lus`}>
      {c.mention ? "@" : c.unread}
    </span>
  );
  return (
    <li
      data-row
      data-conv-id={c.id}
      data-filter-text={`${c.title} ${c.names}`}
      data-unread={unread || undefined}
      data-mention={c.mention || undefined}
      data-muted={c.muted || undefined}
      className="group/row relative"
    >
      <ConversationRowMenu conversationId={c.id} unread={unread} pinned={c.pinned} muted={c.muted} sectionId={c.sectionId} isGroup={c.isGroup}>
      {/* Ligne de 52 px comme dans Teams (lot D5) : avatar 36 px, nom 14 px, aperçu et heure 12 px. */}
      <ChannelLink href={`/conversations/${c.id}`} className={`${preview ? "min-h-[52px] !py-1.5" : "min-h-[36px] !py-1"} !gap-3 pr-8`}>
        <ConvAvatar isGroup={c.isGroup} others={c.others} photoId={c.photoId} size={preview ? undefined : 24} />
        <span className="min-w-0 flex-1">
          <span className="flex items-baseline gap-2">
            <span className={`min-w-0 flex-1 truncate text-[14px] ${unread ? "font-bold" : "font-normal"} ${c.muted ? "text-muted" : ""}`}>{c.title}</span>
            {!!c.proposals && (
              <span className="shrink-0 rounded-full bg-navy px-1.5 text-[11px] font-bold text-white" title={`${c.proposals} proposition${c.proposals > 1 ? "s" : ""} de l’agent IA`} aria-label={`${c.proposals} proposition${c.proposals > 1 ? "s" : ""} de l’agent IA`}>
                IA {c.proposals}
              </span>
            )}
            {!preview && badge}
            <span className="shrink-0 text-[12px] font-normal text-muted"><LocalTime iso={c.lastMessageAt} mode="list" /></span>
          </span>
          {preview && (
            <span className="flex items-center gap-2">
              <DraftPreview conversationId={c.id}>
                <span className={`min-w-0 flex-1 truncate text-[12px] ${unread ? "font-semibold text-text" : "font-normal text-muted"}`}>{c.preview}</span>
              </DraftPreview>
              {badge}
            </span>
          )}
        </span>
      </ChannelLink>
      </ConversationRowMenu>
    </li>
  );
}

export const SectionTitle = ({ children, first = false }: { children: React.ReactNode; first?: boolean }) => (
  <li aria-hidden className={`px-2 pb-1 text-[14px] font-semibold text-text/80 ${first ? "pt-2" : "pt-3"}`}>{children}</li>
);
