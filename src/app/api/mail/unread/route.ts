import { NextResponse } from "next/server";
import { apiUser } from "@/lib/session";
import { mailUnread } from "@/lib/gmail";

/** GET /api/mail/unread → { unread: number | null } (null : compteur inactif ou non autorisé). */
export async function GET() {
  const user = await apiUser();
  if (!user) return NextResponse.json({ error: "Non connecté." }, { status: 401 });
  return NextResponse.json({ unread: await mailUnread(user.id) }, { headers: { "Cache-Control": "no-store" } });
}
