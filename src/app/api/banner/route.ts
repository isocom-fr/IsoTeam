import { bodyTooLarge } from "@/lib/upload-limit";
import { NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { apiUser } from "@/lib/session";
import { db } from "@/lib/db";
import { getStorage } from "@/lib/storage";
import { canWrite, policyError } from "@/lib/channel-policy";
import { canAccessChannel } from "@/lib/channel-access";

/** Image de bandeau d'une annonce (lot C3) : image de 5 Mo au plus, rangée dans les fichiers du canal. */
export async function POST(req: Request) {
  const user = await apiUser();
  if (!user) return NextResponse.json({ error: "Connectez-vous d’abord." }, { status: 401 });
  const tooLarge = bodyTooLarge(req, 5, 1);
  if (tooLarge) return tooLarge;
  const form = await req.formData();
  const channelId = String(form.get("channelId") ?? "");
  const file = form.get("file");
  if (!(file instanceof File) || !file.type.startsWith("image/") || /svg/.test(file.type)) return NextResponse.json({ error: "Choisissez une image (JPEG, PNG, WebP ou GIF)." }, { status: 400 });
  if (file.size > 5 * 1024 * 1024) return NextResponse.json({ error: "Image de 5 Mo au plus." }, { status: 413 });
  const channel = await db.channel.findUnique({ where: { id: channelId } });
  if (!channel) return NextResponse.json({ error: "Canal introuvable." }, { status: 404 });
  const member = await db.membership.findUnique({ where: { userId_teamId: { userId: user.id, teamId: channel.teamId } } });
  if (!member) return NextResponse.json({ error: "Rejoignez l’équipe d’abord." }, { status: 403 });
  // Canal privé (audit du 23/12/2026) : seulement ses membres.
  if (!(await canAccessChannel(channel.id, user.id))) return NextResponse.json({ error: "Canal introuvable." }, { status: 404 });
  if (!canWrite(channel, member.role, false)) return NextResponse.json({ error: policyError(false) }, { status: 403 });
  const ext = file.type.split("/")[1]?.replace(/[^a-z0-9]/g, "") || "img";
  const key = `${channel.teamId}/${channel.id}/banniere-${randomUUID()}.${ext}`;
  await getStorage().put(key, Buffer.from(await file.arrayBuffer()), file.type);
  const f = await db.file.create({
    data: { teamId: channel.teamId, channelId, uploaderId: user.id, name: `Bandeau ${file.name}`.slice(0, 200), mimeType: file.type, size: file.size, storageKey: key },
  });
  return NextResponse.json({ id: f.id });
}

/**
 * DELETE ?id= : retire l'image d'un bandeau envoyée pour une annonce qui n'a finalement pas été publiée
 * (audit du 23/12/2026). Seulement par la personne qui l'a envoyée, et si aucune publication ne l'utilise.
 */
export async function DELETE(req: Request) {
  const user = await apiUser();
  if (!user) return NextResponse.json({ error: "Connectez-vous d’abord." }, { status: 401 });
  const id = new URL(req.url).searchParams.get("id") ?? "";
  const f = await db.file.findUnique({ where: { id } });
  if (!f || f.uploaderId !== user.id || f.messageId) return NextResponse.json({ ok: false }, { status: 404 });
  if (await db.message.count({ where: { bannerFileId: id } })) return NextResponse.json({ ok: false }, { status: 409 });
  await db.file.delete({ where: { id } });
  await getStorage()
    .delete(f.storageKey)
    .catch((e) => console.error("[banner:delete]", e));
  return NextResponse.json({ ok: true });
}
