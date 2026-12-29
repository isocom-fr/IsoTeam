import { ArrowRight, Bell, Clock, ListChecks, MessageCircle, MessageSquareText, MessagesSquare, UserPlus, type LucideIcon } from "lucide-react";
import type { ActivityItem as Item } from "@/lib/activity";
import { Avatar } from "@/components/ui";
import { Emoji } from "@/components/emoji";
import { LocalTime } from "@/components/client/misc";

/** Phrase de la notification : « Benoit a répondu au message », « Antoine vous a mentionné »… */
export function activityVerb(i: Item) {
  if (i.verb) return i.verb;
  const first = i.who.name.split(" ")[0];
  if (i.kind === "mention") return i.via ? `${first} a mentionné @${i.via}` : `${first} vous a mentionné`;
  if (i.kind === "reponse") return `${first} a répondu au message`;
  if (i.kind === "publication") return `${first} a publié un nouveau message`;
  return `${first} a réagi à votre message`;
}

const KIND_ICON: Partial<Record<Item["kind"], LucideIcon>> = {
  reponse: MessagesSquare,
  publication: MessageSquareText,
  commentaire: MessageCircle,
  affectation: UserPlus,
  deplacement: ArrowRight,
  echeance: Clock,
  rappel: Bell,
  consigne: ListChecks,
};

/** Pastille du type de notification, posée en bas à droite de l'avatar, comme dans Teams. */
function KindBadge({ i }: { i: Item }) {
  const base = "absolute -bottom-1 -right-1.5 flex h-5 w-5 items-center justify-center rounded-full ring-2 ring-panel";
  if (i.kind === "reaction" && i.emoji)
    return (
      <span className={`${base} bg-white`} aria-hidden>
        <Emoji e={i.emoji} size={15} />
      </span>
    );
  if (i.kind === "mention")
    return (
      <span className={`${base} bg-coral-50 text-[14px] font-bold leading-none text-coral-700`} aria-hidden>
        @
      </span>
    );
  const Icon = KIND_ICON[i.kind] ?? MessagesSquare;
  return (
    <span className={`${base} bg-navy-50 text-navy`} aria-hidden>
      <Icon size={14} strokeWidth={2} />
    </span>
  );
}

/**
 * Ligne de la liste Activité, au plus près de Teams (lot F) : avatar sans pastille de présence, type de notification
 * en bas à droite de l'avatar, point et titre en gras quand c'est non lu, aperçu sur deux lignes, emplacement « Équipe > Canal ».
 */
export function ActivityRow({ i, active }: { i: Item; active: boolean }) {
  return (
    <span className={`relative flex gap-3 py-2.5 pl-5 pr-9 transition ${active ? "bg-white" : "hover:bg-white"}`}>
      {!i.read && <span className="absolute left-2 top-[17px] h-1.5 w-1.5 rounded-full bg-text" aria-label="Non lu" />}
      <span className="relative h-8 w-8 shrink-0">
        <Avatar id={i.who.id} name={i.who.name} color={i.who.avatarColor} size={32} presence={false} />
        <KindBadge i={i} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-baseline justify-between gap-2">
          <span className={`truncate text-[14px] ${i.read ? "font-normal" : "font-bold"}`}>{activityVerb(i)}</span>
          <span className="shrink-0 text-[12px] text-muted"><LocalTime iso={i.at.toISOString()} mode="list" /></span>
        </span>
        <span className="line-clamp-2 text-[13px] leading-snug text-muted">{i.text}</span>
        <span className="mt-0.5 flex min-w-0 items-center gap-1.5 text-[12px] text-muted">
          <span className="max-w-[50%] shrink-0 truncate">{i.team}</span>
          <span aria-hidden>›</span>
          <span className="min-w-0 truncate">{i.channel}</span>
        </span>
      </span>
    </span>
  );
}
