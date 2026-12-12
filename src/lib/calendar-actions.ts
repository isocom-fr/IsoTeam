"use server";

import { revalidatePath } from "next/cache";
import { signIn } from "@/auth";
import { requireUser } from "@/lib/session";
import { forgetMailUnread } from "@/lib/gmail";
import { calendarEnabled, disconnectCalendar, gmailEnabled, offlineParams } from "@/lib/google-calendar";

/** Relance la connexion Google en demandant le consentement à l'agenda (nécessaire pour obtenir l'accès hors ligne). */
export async function connectGoogleCalendar() {
  const user = await requireUser();
  if (!calendarEnabled()) throw new Error("L'agenda Google n'est pas activé.");
  await signIn(
    "google",
    { redirectTo: "/agenda" },
    {
      prompt: "consent",
      login_hint: user.email,
      ...offlineParams(),
    },
  );
}

/** Même consentement, demandé depuis Mon compte pour afficher le compteur de mails non lus. */
export async function connectGmail() {
  const user = await requireUser();
  if (!gmailEnabled()) throw new Error("Le compteur de mails n'est pas activé.");
  await signIn("google", { redirectTo: "/compte#mail" }, { prompt: "consent", login_hint: user.email, ...offlineParams() });
}

export async function disconnectGmail() {
  const user = await requireUser();
  await disconnectCalendar(user.id);
  forgetMailUnread(user.id);
  revalidatePath("/compte");
}

export async function disconnectGoogleCalendar() {
  const user = await requireUser();
  await disconnectCalendar(user.id);
  forgetMailUnread(user.id);
  revalidatePath("/agenda");
}
