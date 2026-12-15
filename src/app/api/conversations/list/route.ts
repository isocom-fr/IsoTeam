import { NextResponse } from "next/server";
import { apiUser } from "@/lib/session";
import { conversationRowData, listConversations } from "@/lib/chat";

/** Page suivante de la liste des conversations : GET ?avant=<date ISO du dernier message de la page précédente>. */
export async function GET(req: Request) {
  const user = await apiUser();
  if (!user) return NextResponse.json({ error: "Connectez-vous d’abord." }, { status: 401 });
  const avant = new Date(new URL(req.url).searchParams.get("avant") ?? "");
  if (Number.isNaN(avant.getTime())) return NextResponse.json({ error: "Curseur invalide." }, { status: 400 });
  const { rows, next } = await listConversations(user.id, { before: avant });
  return NextResponse.json(
    { rows: rows.filter((c) => !c.pinnedAt).map((c) => conversationRowData(c, user.id)), next: next?.toISOString() ?? null },
    { headers: { "Cache-Control": "no-store" } },
  );
}
