import { NextResponse } from "next/server";
import { apiUser } from "@/lib/session";
import { markConversationRead } from "@/lib/actions";
import { markChannelRead } from "@/lib/channel-actions";

/** Bouton « Marquer comme lu » d'une notification système (lot C4), appelé par le service worker. */
export async function POST(req: Request) {
  const user = await apiUser();
  if (!user) return NextResponse.json({ error: "Connectez-vous d’abord." }, { status: 401 });
  const body = (await req.json().catch(() => ({}))) as { type?: string; id?: string };
  if (typeof body.id !== "string" || !/^[a-z0-9]{6,40}$/.test(body.id)) return NextResponse.json({ error: "Requête invalide." }, { status: 400 });
  try {
    if (body.type === "conversation") await markConversationRead(body.id);
    else if (body.type === "channel") await markChannelRead(body.id);
    else return NextResponse.json({ error: "Requête invalide." }, { status: 400 });
  } catch {
    return NextResponse.json({ error: "Introuvable." }, { status: 404 });
  }
  return NextResponse.json({ ok: true });
}
