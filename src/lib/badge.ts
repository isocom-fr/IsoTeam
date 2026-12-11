import "server-only";
import { unreadByConversation } from "@/lib/chat";
import { loadActivity } from "@/lib/activity";

/** Ce qui attend la personne : notifications non lues + conversations privées non lues. */
export async function badgeCount(user: { id: string; name: string; activityReadAt: Date }) {
  const [conversations, activity] = await Promise.all([
    unreadByConversation(user.id).then((m) => m.size),
    loadActivity(user).then((items) => items.filter((i) => !i.read).length),
  ]);
  return { conversations, activity, total: conversations + activity };
}
