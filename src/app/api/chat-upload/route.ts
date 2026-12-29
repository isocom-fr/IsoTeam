import { bodyTooLarge, maxUploadMb, uploadName } from "@/lib/upload-limit";
import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { apiUser } from "@/lib/session";
import { db } from "@/lib/db";
import { INACTIVE_PEER, assertConversationWritable } from "@/lib/chat";
import { notifyChatMessage } from "@/lib/notify";
import { prepareContent } from "@/lib/rich";
import { getStorage, logStorageError } from "@/lib/storage";
import { slugify } from "@/lib/utils";

/**
 * Pièces jointes d'une conversation privée. Multipart : conversationId, files[] (1 à 10), html facultatif, important.
 * Les fichiers ne sont visibles que des membres de la conversation.
 */
export async function POST(req: Request) {
  const user = await apiUser();
  if (!user) return NextResponse.json({ error: "Connectez-vous d’abord." }, { status: 401 });
  const tooLarge = bodyTooLarge(req, maxUploadMb(), 10);
  if (tooLarge) return tooLarge;
  const form = await req.formData();
  const conversationId = String(form.get("conversationId") ?? "");
  const member = await db.conversationMember.findUnique({ where: { conversationId_userId: { conversationId, userId: user.id } } });
  if (!member) return NextResponse.json({ error: "Conversation introuvable." }, { status: 404 });
  if (!(await assertConversationWritable(conversationId).then(() => true, () => false))) return NextResponse.json({ error: INACTIVE_PEER }, { status: 403 });
  const content = prepareContent({ html: form.get("html")?.toString() });
  if ("error" in content) return NextResponse.json({ error: content.error }, { status: 400 });
  const important = form.get("important") === "1";
  const files = form.getAll("files").filter((f): f is File => f instanceof File && f.size > 0);
  if (files.length === 0) return NextResponse.json({ error: "Aucun fichier." }, { status: 400 });
  if (files.length > 10) return NextResponse.json({ error: "10 fichiers maximum à la fois." }, { status: 400 });
  const maxBytes = maxUploadMb() * 1024 * 1024;
  const tooBig = files.find((f) => f.size > maxBytes);
  if (tooBig) return NextResponse.json({ error: `${tooBig.name} dépasse ${maxUploadMb()} Mo.` }, { status: 413 });

  // Même envoi répété (la réponse s'était perdue) : le message existe déjà.
  const key = String(form.get("clientKey") ?? "");
  const clientKey = /^[A-Za-z0-9-]{8,60}$/.test(key) ? key : null;
  if (clientKey && (await db.chatMessage.count({ where: { authorId: user.id, clientKey } }))) return NextResponse.json({ messageId: null, count: files.length });

  const storage = getStorage();
  const stored: { key: string; file: File }[] = [];
  try {
    for (const file of files) {
      const ext = file.name.includes(".") ? "." + slugify(file.name.split(".").pop() ?? "") : "";
      const key = `conversations/${conversationId}/${randomUUID()}${ext}`;
      await storage.put(key, Buffer.from(await file.arrayBuffer()), file.type || "application/octet-stream");
      stored.push({ key, file });
    }
  } catch (err) {
    await Promise.all(stored.map((s) => storage.delete(s.key).catch(logStorageError)));
    console.error(err);
    return NextResponse.json({ error: "L’envoi a échoué. Réessayez." }, { status: 500 });
  }

  const now = new Date();
  const names = stored.map((s) => uploadName(s.file.name));
  const body = content.body || `📎 ${names.join(", ")}`;
  const messageId = await db.$transaction(async (tx) => {
    const m = await tx.chatMessage.create({ data: { conversationId, authorId: user.id, body, html: content.body ? content.html : null, important, createdAt: now, clientKey } });
    await tx.chatFile.createMany({
      data: stored.map(({ key, file }, i) => ({
        conversationId,
        uploaderId: user.id,
        messageId: m.id,
        name: names[i],
        mimeType: file.type || "application/octet-stream",
        size: file.size,
        storageKey: key,
      })),
    });
    await tx.conversation.update({ where: { id: conversationId }, data: { lastMessageAt: now } });
    await tx.conversationMember.update({ where: { id: member.id }, data: { lastReadAt: now, seenAt: now, markedUnread: false, typingAt: null } });
    return m.id;
  }).catch(async (err) => {
    await Promise.all(stored.map((s) => storage.delete(s.key).catch(logStorageError)));
    console.error("[chat-upload]", err);
    return null;
  });
  if (!messageId) return NextResponse.json({ error: "L’envoi a échoué. Réessayez." }, { status: 500 });
  notifyChatMessage(conversationId, user.id, { id: messageId, body }, important);
  revalidatePath("/", "layout");
  return NextResponse.json({ messageId, count: stored.length });
}
