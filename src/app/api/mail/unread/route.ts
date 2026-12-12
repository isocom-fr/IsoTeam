import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { db } from "@/lib/db";
import { mailUnread } from "@/lib/gmail";

/** GET /api/mail/unread → { unread: number | null } (null : compteur inactif ou non autorisé). */
export async function GET() {
  const session = await auth();
  const id = session?.user?.id;
  const user = id ? await db.user.findUnique({ where: { id }, select: { id: true, active: true } }) : null;
  if (!user || !user.active) return NextResponse.json({ error: "Non connecté." }, { status: 401 });
  return NextResponse.json({ unread: await mailUnread(user.id) }, { headers: { "Cache-Control": "no-store" } });
}
