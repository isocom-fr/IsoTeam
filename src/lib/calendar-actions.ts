"use server";

import { revalidatePath } from "next/cache";
import { signIn } from "@/auth";
import { requireUser } from "@/lib/session";
import { CALENDAR_SCOPE, calendarEnabled, disconnectCalendar } from "@/lib/google-calendar";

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
      scope: `openid email profile ${CALENDAR_SCOPE}`,
      access_type: "offline",
      include_granted_scopes: "true",
    },
  );
}

export async function disconnectGoogleCalendar() {
  const user = await requireUser();
  await disconnectCalendar(user.id);
  revalidatePath("/agenda");
}
