import { Avatar } from "@/components/ui";

/** Avatar de conversation : la personne en 1:1, deux avatars superposés pour un groupe. */
export function ConvAvatar({ isGroup, others, size = 36, card = false, photoId = null }: { isGroup: boolean; others: { id?: string; name: string; avatarColor: string }[]; size?: number; card?: boolean; /** Discussion de groupe avec une image choisie */ photoId?: string | null }) {
  if (isGroup && photoId)
    return (
      <span className="relative inline-flex shrink-0 overflow-hidden rounded-full bg-navy" style={{ width: size, height: size }} aria-hidden="true">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={`/api/photo/c/${photoId}`} alt="" className="h-full w-full object-cover" />
      </span>
    );
  if (!isGroup || others.length < 2) {
    const u = others[0] ?? { name: "?", avatarColor: "#616161" };
    return <Avatar id={u.id} name={u.name} color={u.avatarColor} size={size} card={card} />;
  }
  const s = Math.round(size * 0.68);
  return (
    <span className="relative inline-block shrink-0" style={{ width: size, height: size }} aria-hidden="true">
      <span className="absolute left-0 top-0"><Avatar id={others[0].id} name={others[0].name} color={others[0].avatarColor} size={s} /></span>
      <span className="absolute bottom-0 right-0 rounded-full ring-2 ring-panel"><Avatar id={others[1].id} name={others[1].name} color={others[1].avatarColor} size={s} /></span>
    </span>
  );
}

