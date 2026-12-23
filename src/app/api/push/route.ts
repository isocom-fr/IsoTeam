import { NextResponse } from "next/server";
import { z } from "zod";
import { apiUser } from "@/lib/session";
import { db } from "@/lib/db";
import { isPushEndpointAllowed } from "@/lib/push-endpoint";

/**
 * Abonnements Web Push de la personne connectée.
 * POST   /api/push  { endpoint, keys: { p256dh, auth } }  : enregistre (ou rattache) l'abonnement de cet appareil
 * DELETE /api/push  { endpoint }                          : le supprime (bouton « Désactiver sur cet appareil »)
 */
const subSchema = z.object({
  endpoint: z.string().max(2000).refine(isPushEndpointAllowed, "Service push non reconnu."),
  keys: z.object({ p256dh: z.string().min(10).max(200), auth: z.string().min(8).max(100) }),
});

async function currentUserId() {
  return (await apiUser())?.id ?? null;
}

export async function POST(req: Request) {
  const userId = await currentUserId();
  if (!userId) return NextResponse.json({ error: "Non connecté." }, { status: 401 });
  const parsed = subSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Abonnement invalide." }, { status: 400 });
  const { endpoint, keys } = parsed.data;
  const userAgent = req.headers.get("user-agent")?.slice(0, 300) ?? null;
  // Un endpoint appartient à un seul appareil : s'il change de compte, il suit la personne connectée.
  await db.pushSubscription.upsert({
    where: { endpoint },
    create: { userId, endpoint, p256dh: keys.p256dh, auth: keys.auth, userAgent },
    update: { userId, p256dh: keys.p256dh, auth: keys.auth, userAgent },
  });
  return NextResponse.json({ ok: true });
}

export async function DELETE(req: Request) {
  const userId = await currentUserId();
  if (!userId) return NextResponse.json({ error: "Non connecté." }, { status: 401 });
  const body = (await req.json().catch(() => null)) as { endpoint?: unknown } | null;
  // Corps malformé : 400 plutôt qu'une erreur de Prisma (audit React du 23/12/2026).
  if (body?.endpoint !== undefined && (typeof body.endpoint !== "string" || body.endpoint.length > 1000)) return NextResponse.json({ error: "Requête invalide." }, { status: 400 });
  if (body?.endpoint) await db.pushSubscription.deleteMany({ where: { endpoint: body.endpoint, userId } });
  return NextResponse.json({ ok: true });
}
