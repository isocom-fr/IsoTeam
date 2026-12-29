"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { parisDay } from "@/lib/status";
import { absenceLabel, validateAbsence } from "@/lib/absence-rules";
import { UserError } from "@/lib/user-error";

type State = { error?: string; ok?: string } | undefined;

/** Ajoute une absence ou une période de télétravail (pour soi ; un administrateur peut la saisir pour quelqu'un). */
export async function addAbsence(_: State, formData: FormData): Promise<State> {
  const user = await requireUser();
  const input = {
    kind: String(formData.get("kind") ?? ""),
    startDay: String(formData.get("startDay") ?? ""),
    endDay: String(formData.get("endDay") ?? "") || String(formData.get("startDay") ?? ""),
    // Motif libre (type « Autre ») et plage horaire sur une seule journée (lot F).
    reason: String(formData.get("reason") ?? "").trim().slice(0, 80),
    startTime: String(formData.get("startTime") ?? ""),
    endTime: String(formData.get("endTime") ?? ""),
  };
  const err = validateAbsence(input, parisDay());
  if (err) return { error: err };
  const forId = String(formData.get("userId") ?? "") || user.id;
  if (forId !== user.id) {
    if (user.role !== "ADMIN") return { error: "Seul un administrateur peut saisir l’absence d’une autre personne." };
    if (!(await db.user.findFirst({ where: { id: forId, active: true }, select: { id: true } }))) return { error: "Cette personne n’a plus de compte actif." };
  }
  const message = String(formData.get("message") ?? "").trim().slice(0, 300) || null;
  // Déjà saisi (double clic, oubli) : refusé si la période est identique, signalé si elle en chevauche une autre.
  const others = await db.absence.findMany({ where: { userId: forId, startDay: { lte: input.endDay }, endDay: { gte: input.startDay } } });
  const time = (v: string | null) => v ?? "";
  if (others.some((o) => o.kind === input.kind && o.startDay === input.startDay && o.endDay === input.endDay && time(o.startTime) === input.startTime && time(o.endTime) === input.endTime)) {
    return { error: "Cette période est déjà enregistrée." };
  }
  const clash = others.find((o) => !o.startTime || !input.startTime || (time(o.startTime) < input.endTime && input.startTime < time(o.endTime)));
  await db.absence.create({
    data: {
      userId: forId,
      kind: input.kind,
      startDay: input.startDay,
      endDay: input.endDay,
      reason: input.kind === "autre" ? input.reason : null,
      startTime: input.startTime || null,
      endTime: input.endTime || null,
      message,
      createdById: forId === user.id ? null : user.id,
    },
  });
  revalidatePath("/", "layout");
  return { ok: clash ? `Période enregistrée. Attention, elle en chevauche une autre : ${absenceLabel(clash, parisDay())}.` : "Période enregistrée." };
}

/** Supprime une période (la sienne, ou n'importe laquelle pour un administrateur). */
export async function deleteAbsence(id: string) {
  const user = await requireUser();
  const a = await db.absence.findUnique({ where: { id }, select: { userId: true } });
  if (!a) return;
  if (a.userId !== user.id && user.role !== "ADMIN") throw new UserError("Vous ne pouvez supprimer que vos propres absences.");
  await db.absence.delete({ where: { id } });
  revalidatePath("/", "layout");
}
