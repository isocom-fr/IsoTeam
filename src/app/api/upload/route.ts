import { bodyTooLarge, maxUploadMb, uploadName } from "@/lib/upload-limit";
import { randomUUID } from "node:crypto";
import { canWrite, policyError } from "@/lib/channel-policy";
import { announcementData, createCrossPosts, indexLinks } from "@/lib/post-extras";
import { NextResponse } from "next/server";
import { apiUser } from "@/lib/session";
import { db } from "@/lib/db";
import { canAccessChannel } from "@/lib/channel-access";
import { notifyChannelMessage } from "@/lib/notify";
import { notifyAckRequest } from "@/lib/ack-notify";
import { prepareContent } from "@/lib/rich";
import { getStorage, logStorageError } from "@/lib/storage";
import { slugify } from "@/lib/utils";
import { SUBJECT_REQUIRED } from "@/lib/announce";

/**
 * Multipart upload. Fields: channelId, files[] (1..10), optional html (ou body) + parentId + important.
 * With `asMessage=1` the files are posted to the channel as a message.
 */
export async function POST(req: Request) {
  const user = await apiUser();
  if (!user) return NextResponse.json({ error: "Connectez-vous d’abord." }, { status: 401 });
  const userId = user.id;

  const tooLarge = bodyTooLarge(req, maxUploadMb(), 10);
  if (tooLarge) return tooLarge;
  const form = await req.formData();
  const channelId = String(form.get("channelId") ?? "");
  const asMessage = form.get("asMessage") === "1";
  const content = prepareContent({ html: form.get("html")?.toString(), body: form.get("body")?.toString() });
  if ("error" in content) return NextResponse.json({ error: content.error }, { status: 400 });
  const { body, html } = content;
  const important = form.get("important") === "1";
  const parentId = String(form.get("parentId") ?? "") || null;
  const subject = parentId ? null : String(form.get("subject") ?? "").trim().slice(0, 200) || null;
  const files = form.getAll("files").filter((f): f is File => f instanceof File && f.size > 0);

  const channel = await db.channel.findUnique({ where: { id: channelId } });
  if (!channel) return NextResponse.json({ error: "Canal introuvable." }, { status: 404 });
  const member = await db.membership.findUnique({ where: { userId_teamId: { userId, teamId: channel.teamId } } });
  if (!member) return NextResponse.json({ error: "Rejoignez l’équipe pour partager des fichiers." }, { status: 403 });
  if (!(await canAccessChannel(channelId, userId))) return NextResponse.json({ error: "Canal introuvable." }, { status: 404 }); // canal privé (lot C6)
  if (parentId) {
    const parent = await db.message.findUnique({ where: { id: parentId } });
    if (!parent || parent.channelId !== channelId || parent.parentId || parent.deletedAt) return NextResponse.json({ error: "Cette conversation n’existe plus." }, { status: 404 });
  }
  // Canal modéré : tout envoi, même un simple dépôt de fichiers, suit la règle des publications et réponses.
  if (!canWrite(channel, member.role, !!parentId)) return NextResponse.json({ error: policyError(!!parentId) }, { status: 403 });
  if (files.length === 0 && !body) return NextResponse.json({ error: "Rien à envoyer." }, { status: 400 });
  const ann = parentId || !(asMessage || body) ? { kind: "post" as const } : await announcementData(form, channelId, userId);
  if ("error" in ann) return NextResponse.json({ error: ann.error }, { status: 400 });
  // Objet obligatoire pour une nouvelle publication (une annonce a son titre ; un simple dépôt de fichier n'est pas une publication).
  if ((asMessage || body) && !parentId && ann.kind !== "announcement" && !subject) return NextResponse.json({ error: SUBJECT_REQUIRED }, { status: 400 });
  if (files.length > 10) return NextResponse.json({ error: "10 fichiers maximum à la fois." }, { status: 400 });

  const maxBytes = maxUploadMb() * 1024 * 1024;
  const tooBig = files.find((f) => f.size > maxBytes);
  if (tooBig) return NextResponse.json({ error: `${tooBig.name} dépasse ${maxUploadMb()} Mo.` }, { status: 413 });

  // Même envoi répété (la réponse s'était perdue) : la publication existe déjà.
  const key = String(form.get("clientKey") ?? "");
  const clientKey = /^[A-Za-z0-9-]{8,60}$/.test(key) ? key : null;
  if (clientKey && (await db.message.count({ where: { authorId: userId, clientKey } }))) return NextResponse.json({ messageId: null, count: files.length });

  const storage = getStorage();
  const stored: { key: string; file: File }[] = [];
  try {
    for (const file of files) {
      const ext = file.name.includes(".") ? "." + slugify(file.name.split(".").pop() ?? "") : "";
      const key = `${channel.teamId}/${channel.id}/${randomUUID()}${ext}`;
      await storage.put(key, Buffer.from(await file.arrayBuffer()), file.type || "application/octet-stream");
      stored.push({ key, file });
    }
  } catch (err) {
    await Promise.all(stored.map((s) => storage.delete(s.key).catch(logStorageError)));
    console.error(err);
    return NextResponse.json({ error: "L’envoi a échoué. Réessayez." }, { status: 500 });
  }

  const result = await db.$transaction(async (tx) => {
    const message = asMessage || body
      ? await tx.message.create({ data: { clientKey, channelId, authorId: userId, body, html, parentId, subject, important, ackRequired: !parentId && form.get("ack") === "1", ...ann } })
      : null;
    await tx.file.createMany({
      data: stored.map(({ key, file }) => ({
        teamId: channel.teamId,
        channelId,
        uploaderId: userId,
        messageId: message?.id ?? null,
        name: uploadName(file.name),
        mimeType: file.type || "application/octet-stream",
        size: file.size,
        storageKey: key,
      })),
    });
    return { messageId: message?.id ?? null, count: stored.length };
  }).catch(async (err) => {
    // Rien en base : les fichiers déjà déposés sont retirés du stockage, sinon ils y restent pour toujours.
    await Promise.all(stored.map((s) => storage.delete(s.key).catch(logStorageError)));
    console.error("[upload]", err);
    return null;
  });
  if (!result) return NextResponse.json({ error: "L’envoi a échoué. Réessayez." }, { status: 500 });

  if (result.messageId) {
    const created = await db.message.findUnique({ where: { id: result.messageId } });
    if (created) {
      await indexLinks(created);
      // Publier dans plusieurs canaux : les copies reprennent le texte et les pièces jointes.
      const also = String(form.get("alsoIn") ?? "").split(",").filter(Boolean);
      if (!parentId && also.length) await createCrossPosts(created, also, userId);
    }
    notifyChannelMessage(result.messageId);
    if (created?.ackRequired) notifyAckRequest(result.messageId);
  }
  return NextResponse.json(result);
}
