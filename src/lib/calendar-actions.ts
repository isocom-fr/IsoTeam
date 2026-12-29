"use server";

import { revalidatePath } from "next/cache";
import { signIn } from "@/auth";
import { requireUser } from "@/lib/session";
import { forgetMailUnread } from "@/lib/gmail";
import { forgetAgendaFeed } from "@/lib/agenda-feed";
import { CalendarAuthError, calendarEnabled, calendarWriteEnabled, createMeeting, disconnectCalendar, gmailEnabled, offlineParams, respondToEvent } from "@/lib/google-calendar";
import { db } from "@/lib/db";
import { zonedToUtc } from "@/lib/ics";
import { UserError } from "@/lib/user-error";

/** Relance la connexion Google en demandant le consentement à l'agenda (nécessaire pour obtenir l'accès hors ligne). */
export async function connectGoogleCalendar(formData?: FormData) {
  const user = await requireUser();
  if (!calendarEnabled()) throw new UserError("L'agenda Google n'est pas activé.");
  // Retour sur l'accueil quand la connexion est lancée depuis son bloc « Mes événements du jour ».
  const back = formData?.get("retour") === "/accueil" ? "/accueil" : "/agenda";
  forgetAgendaFeed(user.id);
  await signIn(
    "google",
    { redirectTo: back },
    {
      prompt: "consent",
      login_hint: user.email,
      ...offlineParams(true),
    },
  );
}

/** Même consentement, demandé depuis Mon compte pour afficher le compteur de mails non lus. */
export async function connectGmail() {
  const user = await requireUser();
  if (!gmailEnabled()) throw new UserError("Le compteur de mails n'est pas activé.");
  await signIn("google", { redirectTo: "/compte#mail" }, { prompt: "consent", login_hint: user.email, ...offlineParams() });
}

/** Accueil : autorise l'aperçu des mails non lus (expéditeur et objet, droit gmail.metadata). */
export async function connectMailPreview() {
  const user = await requireUser();
  if (!gmailEnabled()) throw new UserError("Le compteur de mails n'est pas activé.");
  forgetMailUnread(user.id);
  await signIn("google", { redirectTo: "/accueil" }, { prompt: "consent", login_hint: user.email, ...offlineParams(false, true) });
}

export async function disconnectGmail() {
  const user = await requireUser();
  await disconnectCalendar(user.id);
  forgetMailUnread(user.id);
  forgetAgendaFeed(user.id);
  revalidatePath("/compte");
}

export async function disconnectGoogleCalendar() {
  const user = await requireUser();
  await disconnectCalendar(user.id);
  forgetMailUnread(user.id);
  forgetAgendaFeed(user.id);
  revalidatePath("/agenda");
}

/** Répondre à une invitation depuis l'agenda (lot C6). */
export async function respondInvitation(calendarId: string, eventId: string, response: "accepted" | "declined" | "tentative", comment?: string) {
  const user = await requireUser();
  if (!calendarWriteEnabled()) throw new UserError("La réponse aux invitations n’est pas activée.");
  if (!["accepted", "declined", "tentative"].includes(response)) throw new UserError("Réponse inconnue.");
  await respondToEvent(user.id, calendarId, eventId, response, comment?.trim() || undefined);
  forgetAgendaFeed(user.id);
  revalidatePath("/agenda");
}

/** « Nouvelle réunion » : titre, participants IsoTeams, date, heure, durée ; lien Meet créé par Google Agenda (lot C6). */
export async function createMeetingAction(_: { error?: string; ok?: string } | undefined, formData: FormData): Promise<{ error?: string; ok?: string }> {
  const user = await requireUser();
  if (!calendarWriteEnabled()) return { error: "La création de réunions n’est pas activée." };
  const title = String(formData.get("title") ?? "").trim().slice(0, 200);
  const day = String(formData.get("date") ?? "");
  const time = String(formData.get("time") ?? "");
  const minutes = Math.min(480, Math.max(15, Number(formData.get("minutes")) || 30));
  if (!title) return { error: "Donnez un titre à la réunion." };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !/^\d{2}:\d{2}$/.test(time)) return { error: "Choisissez la date et l’heure." };
  const [y, mo, d] = day.split("-").map(Number);
  const [h, mi] = time.split(":").map(Number);
  const start = new Date(zonedToUtc(y, mo, d, h, mi, 0, "Europe/Paris"));
  if (start.getTime() < Date.now() - 5 * 60_000) return { error: "Choisissez une heure à venir." };
  const ids = formData.getAll("people").map(String).filter((id) => id !== user.id).slice(0, 50);
  const people = await db.user.findMany({ where: { id: { in: ids }, active: true }, select: { email: true } });
  try {
    const r = await createMeeting(user.id, { title, start, minutes, emails: people.map((p) => p.email), description: String(formData.get("description") ?? "").slice(0, 2000) || undefined });
    forgetAgendaFeed(user.id);
    revalidatePath("/agenda");
    return { ok: r.meetUrl ? `Réunion créée. Lien Meet : ${r.meetUrl}` : "Réunion créée dans votre agenda Google." };
  } catch (e) {
    return { error: e instanceof UserError || e instanceof CalendarAuthError ? e.message : "Création impossible. Réessayez." };
  }
}

/** Agendas affichés dans « Mes événements à venir » de l'Accueil (lot G) : on enregistre ceux qui sont masqués. */
export async function setHomeHiddenCalendars(hidden: string[]) {
  const user = await requireUser();
  const clean = [...new Set(hidden.filter((h) => typeof h === "string" && h.length > 0 && h.length <= 300))].slice(0, 100);
  await db.user.update({ where: { id: user.id }, data: { homeHiddenCalendars: clean } });
  revalidatePath("/accueil");
}
