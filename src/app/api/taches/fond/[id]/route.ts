import { bodyTooLarge } from "@/lib/upload-limit";
import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { apiUser } from "@/lib/session";
import { imageSizeError } from "@/lib/image-size";
import { db } from "@/lib/db";
import { getStorage, logStorageError } from "@/lib/storage";
import { visibleProjectsWhere } from "@/lib/tasks";
import { BG_IMAGE_PREFIX, bgImageKey } from "@/lib/task-colors";

const TYPES: Record<string, string> = { jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp", gif: "image/gif" };
const MAX_BYTES = 8 * 1024 * 1024;

const currentUser = apiUser;

/** Image de fond d'un projet de tâches (lot G, comme Planka) : servie aux personnes qui voient le projet. */
export async function GET(_: Request, ctx: RouteContext<"/api/taches/fond/[id]">) {
  const { id } = await ctx.params;
  const user = await currentUser();
  if (!user) return new Response("Connectez-vous d’abord.", { status: 401 });
  const project = await db.taskProject.findFirst({ where: { id, ...visibleProjectsWhere(user.id) }, select: { background: true } });
  const key = bgImageKey(project?.background);
  if (!key) return new Response("Aucune image de fond.", { status: 404 });
  const data = await getStorage().get(key).catch(() => null);
  if (!data) return new Response("Image introuvable.", { status: 404 });
  const ext = key.split(".").pop()?.toLowerCase() ?? "";
  return new Response(new Uint8Array(data), {
    headers: { "Content-Type": TYPES[ext] ?? "application/octet-stream", "Cache-Control": "private, max-age=31536000, immutable", "X-Content-Type-Options": "nosniff" },
  });
}

/** Envoi d'une image de fond (gestionnaires du projet) : JPEG, PNG, WebP ou GIF, 8 Mo au plus. */
export async function POST(req: Request, ctx: RouteContext<"/api/taches/fond/[id]">) {
  const { id } = await ctx.params;
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "Connectez-vous d’abord." }, { status: 401 });
  const project = await db.taskProject.findUnique({ where: { id }, include: { managers: { select: { userId: true } } } });
  const manager = project && (project.ownerId === user.id || (!project.ownerId && project.managers.some((m) => m.userId === user.id)));
  if (!project || !manager) return NextResponse.json({ error: "Seuls les gestionnaires du projet changent son fond." }, { status: 403 });
  const tooLarge = bodyTooLarge(req, 8, 1);
  if (tooLarge) return tooLarge;
  const file = (await req.formData()).get("file");
  if (!(file instanceof File) || file.size === 0) return NextResponse.json({ error: "Choisissez une image." }, { status: 400 });
  const ext = (file.name.split(".").pop() ?? "").toLowerCase();
  if (!TYPES[ext] || !file.type.startsWith("image/")) return NextResponse.json({ error: "Image JPEG, PNG, WebP ou GIF seulement." }, { status: 400 });
  if (file.size > MAX_BYTES) return NextResponse.json({ error: "L’image dépasse 8 Mo." }, { status: 413 });
  const data = Buffer.from(await file.arrayBuffer());
  const tooBig = await imageSizeError(data, 8000);
  if (tooBig) return NextResponse.json({ error: tooBig }, { status: 415 });
  const storage = getStorage();
  const key = `taches-fonds/${project.id}/${randomUUID()}.${ext === "jpeg" ? "jpg" : ext}`;
  await storage.put(key, data, TYPES[ext]);
  const old = bgImageKey(project.background);
  await db.taskProject.update({ where: { id: project.id }, data: { background: `${BG_IMAGE_PREFIX}${key}` } });
  if (old) await storage.delete(old).catch(logStorageError);
  revalidatePath("/taches", "layout");
  return NextResponse.json({ ok: true });
}
