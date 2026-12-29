import { bodyTooLarge, maxUploadMb, uploadName } from "@/lib/upload-limit";
import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { apiUser } from "@/lib/session";
import { db } from "@/lib/db";
import { getStorage, logStorageError } from "@/lib/storage";
import { requireLiveCard } from "@/lib/tasks";
import { recordAction } from "@/lib/task-events";
import { slugify } from "@/lib/utils";

/** Envoi de pièces jointes sur une carte. Champs : cardId, files[] (1 à 10). La première image devient la couverture. */
export async function POST(req: Request) {
  const user = await apiUser();
  if (!user) return NextResponse.json({ error: "Connectez-vous d’abord." }, { status: 401 });

  const tooLarge = bodyTooLarge(req, maxUploadMb(), 10);
  if (tooLarge) return tooLarge;
  const form = await req.formData();
  const cardId = String(form.get("cardId") ?? "");
  let access;
  try {
    access = await requireLiveCard(cardId, user, true);
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 403 });
  }
  const files = form.getAll("files").filter((f): f is File => f instanceof File && f.size > 0);
  if (files.length === 0) return NextResponse.json({ error: "Aucun fichier." }, { status: 400 });
  if (files.length > 10) return NextResponse.json({ error: "10 fichiers maximum à la fois." }, { status: 400 });
  const maxMb = maxUploadMb();
  const tooBig = files.find((f) => f.size > maxMb * 1024 * 1024);
  if (tooBig) return NextResponse.json({ error: `${tooBig.name} dépasse ${maxMb} Mo.` }, { status: 413 });

  const storage = getStorage();
  const stored: { key: string; file: File }[] = [];
  try {
    for (const file of files) {
      const ext = file.name.includes(".") ? "." + slugify(file.name.split(".").pop() ?? "") : "";
      const key = `taches/${access.card.boardId}/${access.card.id}/${randomUUID()}${ext}`;
      await storage.put(key, Buffer.from(await file.arrayBuffer()), file.type || "application/octet-stream");
      stored.push({ key, file });
    }
  } catch (err) {
    await Promise.all(stored.map((s) => storage.delete(s.key).catch(logStorageError)));
    console.error(err);
    return NextResponse.json({ error: "L’envoi a échoué. Réessayez." }, { status: 500 });
  }

  const created = await db.$transaction(
    stored.map(({ key, file }) =>
      db.taskAttachment.create({
        data: { cardId: access.card.id, creatorId: user.id, name: uploadName(file.name), mimeType: file.type || "application/octet-stream", size: file.size, storageKey: key },
      }),
    ),
  ).catch(async (err) => {
    await Promise.all(stored.map((s) => storage.delete(s.key).catch(logStorageError)));
    console.error("[taches:pieces-jointes]", err);
    return null;
  });
  if (!created) return NextResponse.json({ error: "L’envoi a échoué. Réessayez." }, { status: 500 });
  const image = created.find((a) => a.mimeType?.startsWith("image/") && !a.mimeType.includes("svg"));
  if (image && !access.card.coverAttachmentId) await db.taskCard.update({ where: { id: access.card.id }, data: { coverAttachmentId: image.id } });
  for (const a of created) await recordAction(access.card.id, user.id, "addAttachment", { name: a.name });
  revalidatePath("/taches", "layout");
  return NextResponse.json({ count: created.length });
}
