import { apiUser } from "@/lib/session";
import { db } from "@/lib/db";
import { serveFile } from "@/lib/file-response";
import { requireCard } from "@/lib/tasks";

/** Téléchargement d'une pièce jointe : réservé aux personnes qui voient le tableau. */
export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const userId = (await apiUser())?.id;
  if (!userId) return new Response("Unauthorized", { status: 401 });
  const a = await db.taskAttachment.findUnique({ where: { id } });
  if (!a || !a.storageKey) return new Response("Not found", { status: 404 });
  try {
    await requireCard(a.cardId, { id: userId }, false);
  } catch {
    return new Response("Not found", { status: 404 });
  }
  return serveFile(req, { name: a.name, mimeType: a.mimeType ?? "application/octet-stream", storageKey: a.storageKey, size: a.size });
}
