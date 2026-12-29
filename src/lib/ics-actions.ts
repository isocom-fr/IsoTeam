"use server";

import { revalidatePath } from "next/cache";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { audit } from "@/lib/audit";
import { checkIcsUrl, fetchIcs, ICS_COLORS, MAX_SUBSCRIPTIONS, normalizeIcsUrl } from "@/lib/ics-subscriptions";
import type { FormState } from "@/lib/actions";
import { UserError } from "@/lib/user-error";
import { forgetAgendaFeed, forgetAllAgendaFeeds } from "@/lib/agenda-feed";

/**
 * Ajoute un calendrier ICS (lot C5). Personnel par défaut ; « pour tout le monde » réservé aux administrateurs.
 * L'adresse est vérifiée et lue tout de suite : une adresse qui ne donne pas un calendrier est refusée.
 */
export async function addCalendarSubscription(_: FormState, formData: FormData): Promise<FormState> {
  const user = await requireUser();
  const url = normalizeIcsUrl(String(formData.get("url") ?? ""));
  const name = String(formData.get("name") ?? "").trim().slice(0, 60);
  const colorIn = String(formData.get("color") ?? "");
  const color = ICS_COLORS.includes(colorIn) ? colorIn : ICS_COLORS[0];
  const shared = formData.get("shared") === "1";
  if (shared && user.role !== "ADMIN") return { error: "Seul un administrateur peut ajouter un calendrier pour tout le monde." };
  if (!name) return { error: "Donnez un nom au calendrier." };
  if (url.length > 2000) return { error: "Adresse trop longue." };
  const bad = await checkIcsUrl(url);
  if (bad) return { error: bad };
  const where = shared ? { userId: null } : { userId: user.id };
  if ((await db.calendarSubscription.count({ where })) >= MAX_SUBSCRIPTIONS) return { error: `${MAX_SUBSCRIPTIONS} calendriers au plus.` };
  if (await db.calendarSubscription.findFirst({ where: { ...where, url } })) return { error: "Ce calendrier est déjà ajouté." };
  let events;
  try {
    events = await fetchIcs(url);
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Lecture du calendrier impossible." };
  }
  const sub = await db.calendarSubscription.create({
    data: { userId: shared ? null : user.id, name, color, url, events: events as unknown as Prisma.InputJsonValue, fetchedAt: new Date() },
  });
  if (shared) await audit({ actorId: user.id, action: "agenda.add", targetType: "calendar", targetId: sub.id, targetName: name, after: { url } });
  if (shared) forgetAllAgendaFeeds();
  else forgetAgendaFeed(user.id);
  revalidatePath("/agenda");
  return { ok: `« ${name} » ajouté (${events.length} événement${events.length > 1 ? "s" : ""}).` };
}

/** Retire un calendrier : le sien, ou un calendrier pour tout le monde (administrateur). */
export async function removeCalendarSubscription(id: string) {
  const user = await requireUser();
  const sub = await db.calendarSubscription.findUnique({ where: { id } });
  if (!sub) return;
  if (sub.userId ? sub.userId !== user.id : user.role !== "ADMIN") throw new UserError("Vous ne pouvez pas retirer ce calendrier.");
  await db.calendarSubscription.delete({ where: { id } });
  if (!sub.userId) await audit({ actorId: user.id, action: "agenda.delete", targetType: "calendar", targetId: id, targetName: sub.name, before: { url: sub.url } });
  if (sub.userId) forgetAgendaFeed(user.id);
  else forgetAllAgendaFeeds();
  revalidatePath("/agenda");
}
