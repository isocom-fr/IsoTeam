import { auth } from "@/auth";
import { db } from "@/lib/db";
import { getStorage } from "@/lib/storage";
import { requireCard } from "@/lib/tasks";

/** Téléchargement d'une pièce jointe : réservé aux personnes qui voient le tableau. */
export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) return new Response("Unauthorized", { status: 401 });
  const user = await db.user.findUnique({ where: { id: userId }, select: { active: true } });
  if (!user?.active) return new Response("Unauthorized", { status: 401 });
  const a = await db.taskAttachment.findUnique({ where: { id } });
  if (!a || !a.storageKey) return new Response("Not found", { status: 404 });
  try {
    await requireCard(a.cardId, { id: userId }, false);
  } catch {
    return new Response("Not found", { status: 404 });
  }
  const data = await getStorage().get(a.storageKey);
  if (!data) return new Response("File content missing", { status: 410 });
  const mime = a.mimeType ?? "application/octet-stream";
  const download = new URL(req.url).searchParams.get("download") === "1";
  const risky = /html|xml|svg|javascript/.test(mime);
  const disposition = download || (risky && !mime.startsWith("image/svg")) ? "attachment" : "inline";
  return new Response(new Uint8Array(data), {
    headers: {
      "Content-Type": mime,
      "Content-Length": String(data.length),
      "Content-Disposition": `${disposition}; filename*=UTF-8''${encodeURIComponent(a.name)}`,
      "Content-Security-Policy": "default-src 'none'; img-src 'self' data:; style-src 'unsafe-inline'; sandbox",
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, max-age=300",
    },
  });
}
