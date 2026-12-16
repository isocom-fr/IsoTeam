import "server-only";
import { db } from "@/lib/db";

/**
 * Ligne système d'une conversation de groupe (« X a ajouté Y », « X a renommé le groupe en … »).
 * Elle ne compte pas comme non lue, ne notifie pas et ne fait pas remonter la conversation dans la liste.
 */
export async function systemMessage(conversationId: string, actorId: string, text: string) {
  try {
    await db.chatMessage.create({ data: { conversationId, authorId: actorId, body: text.slice(0, 500), kind: "system" } });
  } catch (e) {
    console.error("Message système :", e);
  }
}

/** « Marine, Louis et Aurélie » */
export function namesList(names: string[]) {
  return names.length <= 1 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} et ${names.at(-1)}`;
}
