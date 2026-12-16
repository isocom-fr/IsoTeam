"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { isKnownEmoji, SKIN_TONES } from "@/lib/emoji";

/** Préférences de rédaction et d'actions sur un message (Mon compte, sélecteur de réactions). */
export async function setComposePrefs(p: { enterSends?: boolean; rightClickActions?: boolean; quickReactions?: string[]; skinTone?: string | null }) {
  const user = await requireUser();
  const data: { enterSends?: boolean; rightClickActions?: boolean; quickReactions?: string[]; skinTone?: string | null } = {};
  if (typeof p.enterSends === "boolean") data.enterSends = p.enterSends;
  if (typeof p.rightClickActions === "boolean") data.rightClickActions = p.rightClickActions;
  if (Array.isArray(p.quickReactions)) {
    const list = p.quickReactions.filter((e) => typeof e === "string" && e.length <= 16 && isKnownEmoji(e)).slice(0, 4);
    if (list.length !== 4 && list.length !== 0) return { error: "Choisissez 4 réactions." };
    data.quickReactions = list;
  }
  if (p.skinTone !== undefined) data.skinTone = SKIN_TONES.some((t) => t.id === (p.skinTone ?? "")) && p.skinTone ? p.skinTone : null;
  await db.user.update({ where: { id: user.id }, data });
  revalidatePath("/", "layout");
  return {};
}
