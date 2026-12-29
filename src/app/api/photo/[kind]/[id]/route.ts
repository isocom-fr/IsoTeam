import { bodyTooLarge } from "@/lib/upload-limit";
import { systemMessage } from "@/lib/chat-system";
import { NextResponse } from "next/server";
import { imageSizeError } from "@/lib/image-size";
import { db } from "@/lib/db";
import { getStorage, logStorageError } from "@/lib/storage";
import { apiUser } from "@/lib/session";

/**
 * Photos de profil (kind = "u"), images d'équipe (kind = "t") et de discussion de groupe (kind = "c").
 * GET  : l'image, ou un pixel transparent s'il n'y en a pas (les initiales restent visibles dessous).
 * POST : remplace l'image (JPEG, PNG ou WebP, 600 Ko au plus ; recadrée en carré par le navigateur).
 * DELETE : revient aux initiales.
 * Droits : sa propre photo ou administrateur ; pour une équipe, propriétaire de l'équipe ou administrateur.
 */

const MAX_BYTES = 600 * 1024;
const EMPTY_GIF = Buffer.from("R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7", "base64");
type Ctx = { params: Promise<{ kind: string; id: string }> };

async function record(kind: string, id: string) {
  if (kind === "u") return db.user.findUnique({ where: { id }, select: { photoKey: true, photoAt: true } });
  if (kind === "t") return db.team.findUnique({ where: { id }, select: { photoKey: true, photoAt: true } });
  if (kind === "c") return db.conversation.findUnique({ where: { id }, select: { photoKey: true, photoAt: true } });
  return null;
}

export async function GET(req: Request, { params }: Ctx) {
  const { kind, id } = await params;
  // Lecture : compte actif et session encore valable (une seule requête en base, voir currentAccount).
  const uid = (await apiUser())?.id;
  if (!uid) return new Response("Unauthorized", { status: 401 });
  // Image d'une discussion de groupe : réservée à ses membres.
  if (kind === "c" && !(await db.conversationMember.findUnique({ where: { conversationId_userId: { conversationId: id, userId: uid } }, select: { id: true } })))
    return new Response("Not found", { status: 404 });
  // Image d'une équipe privée : réservée à ses membres et aux administrateurs.
  if (kind === "t" && (await apiUser())?.role !== "ADMIN" && !(await db.team.count({ where: { id, OR: [{ visibility: "PUBLIC" }, { memberships: { some: { userId: uid } } }] } })))
    return new Response("Not found", { status: 404 });
  const r = await record(kind, id);
  const etag = `"${r?.photoAt?.getTime() ?? "none"}"`;
  const headers = { ETag: etag, "Cache-Control": "private, no-cache" };
  if (req.headers.get("if-none-match") === etag) return new Response(null, { status: 304, headers });
  if (!r?.photoKey) return new Response(new Uint8Array(EMPTY_GIF), { headers: { ...headers, "Content-Type": "image/gif" } });
  const data = await getStorage().get(r.photoKey).catch(() => null);
  if (!data) return new Response(new Uint8Array(EMPTY_GIF), { headers: { ...headers, "Content-Type": "image/gif" } });
  const type = data[0] === 0x89 ? "image/png" : data[0] === 0x52 ? "image/webp" : "image/jpeg";
  return new Response(new Uint8Array(data), { headers: { ...headers, "Content-Type": type, "X-Content-Type-Options": "nosniff" } });
}

async function allowed(kind: string, id: string) {
  const user = await apiUser();
  if (!user) return null;
  if (user.role === "ADMIN") return user;
  if (kind === "u") return user.id === id ? user : null;
  if (kind === "t") {
    const m = await db.membership.findUnique({ where: { userId_teamId: { userId: user.id, teamId: id } }, select: { role: true } });
    return m?.role === "OWNER" ? user : null;
  }
  if (kind === "c") {
    // Discussion de groupe : tout membre peut changer l'image, comme dans Teams.
    const m = await db.conversationMember.findUnique({ where: { conversationId_userId: { conversationId: id, userId: user.id } }, select: { conversation: { select: { isGroup: true } } } });
    return m?.conversation.isGroup ? user : null;
  }
  return null;
}

function imageType(b: Buffer) {
  if (b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "jpg";
  if (b.length > 8 && b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "png";
  if (b.length > 12 && b.subarray(0, 4).toString() === "RIFF" && b.subarray(8, 12).toString() === "WEBP") return "webp";
  return null;
}

async function save(kind: string, id: string, photoKey: string | null) {
  const data = { photoKey, photoAt: photoKey ? new Date() : null };
  const prev = await record(kind, id);
  if (!prev) return false;
  if (kind === "u") await db.user.update({ where: { id }, data });
  else if (kind === "t") await db.team.update({ where: { id }, data });
  else await db.conversation.update({ where: { id }, data });
  if (prev.photoKey && prev.photoKey !== photoKey) await getStorage().delete(prev.photoKey).catch(logStorageError);
  return true;
}

/** Ligne système « X a changé l'image du groupe ». */
async function groupPhotoLine(conversationId: string, what: string) {
  const user = await apiUser();
  if (user) await systemMessage(conversationId, user.id, `${user.name} ${what}`);
}

export async function POST(req: Request, { params }: Ctx) {
  const { kind, id } = await params;
  if (kind !== "u" && kind !== "t" && kind !== "c") return NextResponse.json({ error: "Type inconnu." }, { status: 404 });
  if (!(await allowed(kind, id))) return NextResponse.json({ error: "Vous ne pouvez pas modifier cette image." }, { status: 403 });
  const tooLarge = bodyTooLarge(req, 10, 1);
  if (tooLarge) return tooLarge;
  const form = await req.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof Blob)) return NextResponse.json({ error: "Choisissez une image." }, { status: 400 });
  if (file.size > MAX_BYTES) return NextResponse.json({ error: "Image trop lourde (600 Ko au plus)." }, { status: 413 });
  const buf = Buffer.from(await file.arrayBuffer());
  const ext = imageType(buf);
  if (!ext) return NextResponse.json({ error: "Format non pris en charge (JPEG, PNG ou WebP)." }, { status: 415 });
  const tooBig = await imageSizeError(buf, 2048);
  if (tooBig) return NextResponse.json({ error: tooBig }, { status: 415 });
  const key = `photos/${kind}/${id}-${Date.now()}.${ext}`;
  await getStorage().put(key, buf, ext === "jpg" ? "image/jpeg" : `image/${ext}`);
  if (!(await save(kind, id, key))) {
    await getStorage().delete(key).catch(logStorageError);
    return NextResponse.json({ error: "Introuvable." }, { status: 404 });
  }
  if (kind === "c") await groupPhotoLine(id, "a changé l’image du groupe");
  return NextResponse.json({ ok: true });
}

export async function DELETE(_req: Request, { params }: Ctx) {
  const { kind, id } = await params;
  if (kind !== "u" && kind !== "t" && kind !== "c") return NextResponse.json({ error: "Type inconnu." }, { status: 404 });
  if (!(await allowed(kind, id))) return NextResponse.json({ error: "Vous ne pouvez pas modifier cette image." }, { status: 403 });
  await save(kind, id, null);
  if (kind === "c") await groupPhotoLine(id, "a retiré l’image du groupe");
  return NextResponse.json({ ok: true });
}
