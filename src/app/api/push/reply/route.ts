import { NextResponse } from "next/server";
import { apiUser } from "@/lib/session";
import { sendChatMessage } from "@/lib/actions";

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/**
 * Réponse tapée directement dans la notification (navigateurs qui le permettent), lot C4 :
 * seulement pour une conversation ; ailleurs, « Répondre » ouvre IsoTeams avec la zone de saisie active.
 */
export async function POST(req: Request) {
  const user = await apiUser();
  if (!user) return NextResponse.json({ error: "Connectez-vous d’abord." }, { status: 401 });
  const body = (await req.json().catch(() => ({}))) as { id?: string; text?: string };
  const text = typeof body.text === "string" ? body.text.trim().slice(0, 4000) : "";
  if (typeof body.id !== "string" || !/^[a-z0-9]{6,40}$/.test(body.id) || !text) return NextResponse.json({ error: "Requête invalide." }, { status: 400 });
  const res = await sendChatMessage(body.id, text.split("\n").map((l) => `<p>${esc(l)}</p>`).join(""));
  if (res?.error) return NextResponse.json({ error: res.error }, { status: 400 });
  return NextResponse.json({ ok: true });
}
