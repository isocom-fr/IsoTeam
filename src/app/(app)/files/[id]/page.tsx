import Link from "next/link";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { canAccessChannel } from "@/lib/channel-access";
import { deleteFile } from "@/lib/actions";
import { requireUser } from "@/lib/session";
import { getStorage } from "@/lib/storage";
import { fileKind, formatBytes } from "@/lib/utils";
import { Avatar, FileIcon, PageSkeleton } from "@/components/ui";
import { IconBack, IconDownload, IconExternal } from "@/components/icons";
import { ConfirmAction } from "@/components/client/forms";
import { LocalTime } from "@/components/client/misc";
import { plainText } from "@/lib/emojis";
import { parseCsv } from "@/lib/csv";

const TEXT_PREVIEW_LIMIT = 200_000;

/** Texte en UTF-8, sinon en Windows-1252 (fichiers enregistrés par Excel en français). */
function decodeText(data: Buffer) {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(data);
  } catch {
    return new TextDecoder("windows-1252").decode(data);
  }
}

function CsvPreview({ text }: { text: string }) {
  const rows = parseCsv(text, 101);
  const [head, ...body] = rows;
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm">
        <thead className="bg-paper text-xs uppercase text-muted">
          <tr>{head.map((h, i) => <th key={i} className="whitespace-nowrap px-3 py-2 font-semibold">{h}</th>)}</tr>
        </thead>
        <tbody className="divide-y divide-line">
          {body.map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j} className="whitespace-nowrap px-3 py-1.5">{c}</td>)}</tr>)}
        </tbody>
      </table>
    </div>
  );
}

async function Preview({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requireUser();
  const file = await db.file.findUnique({ where: { id }, include: { uploader: true, team: true, channel: true, message: true } });
  if (!file || file.message?.deletedAt) notFound();
  const [membership, allowed] = await Promise.all([
    db.membership.findUnique({ where: { userId_teamId: { userId: user.id, teamId: file.teamId } } }),
    canAccessChannel(file.channelId, user.id), // canal privé (lot C6)
  ]);
  if (!membership && file.team.visibility !== "PUBLIC") notFound();
  if (!allowed) notFound();

  const kind = fileKind(file.mimeType, file.name);
  const ext = file.name.split(".").pop()?.toLowerCase();
  const isTextual = file.mimeType.startsWith("text/") || ["md", "txt", "json", "csv", "log"].includes(ext ?? "");
  let text: string | null = null;
  if (isTextual && file.size <= TEXT_PREVIEW_LIMIT) {
    const data = await getStorage().get(file.storageKey);
    text = data ? decodeText(data) : null;
  }
  const canDelete = file.uploaderId === user.id || membership?.role === "OWNER";
  const src = `/api/files/${file.id}`;

  return (
    <div className="mx-auto w-full max-w-5xl p-4 sm:p-8">
      <Link href={`/t/${file.team.slug}/${file.channel.slug}`} className="mb-4 inline-flex items-center gap-1 text-sm text-muted hover:text-text">
        <IconBack width={16} height={16} /> {file.team.name} › {file.channel.isDefault ? "Général" : file.channel.name}
      </Link>
      <div className="mb-5 flex flex-wrap items-start gap-3">
        <FileIcon mime={file.mimeType} name={file.name} size={44} />
        <div className="min-w-[12rem] flex-1">
          <h1 className="break-words [overflow-wrap:anywhere] font-display text-xl font-bold text-navy">{file.name}</h1>
          <p className="mt-1 flex flex-wrap items-center gap-2 text-sm text-muted">
            <Avatar id={file.uploader.id} name={file.uploader.name} color={file.uploader.avatarColor} size={20} />
            {file.uploader.name} · <LocalTime iso={file.createdAt.toISOString()} mode="datetime" /> · {formatBytes(file.size)}
          </p>
        </div>
        <div className="flex gap-2">
          <a href={src} target="_blank" rel="noreferrer" className="btn btn-outline"><IconExternal width={16} height={16} /> Ouvrir</a>
          <a href={`${src}?download=1`} className="btn btn-primary"><IconDownload width={16} height={16} /> Télécharger</a>
        </div>
      </div>

      {file.message?.body && (
        <blockquote className="mb-5 rounded-md border-l-4 border-coral bg-white px-4 py-3 text-sm">
          <span className="text-muted">Publié avec : </span>{plainText(file.message.body)}
        </blockquote>
      )}

      <div className="card overflow-hidden">
        {kind === "image" ? (
          <div className="flex justify-center bg-[repeating-conic-gradient(#f0f0f0_0%_25%,#fff_0%_50%)] bg-[length:20px_20px] p-4">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={src} alt={file.name} className="max-h-[70vh] max-w-full rounded-md shadow" />
          </div>
        ) : kind === "pdf" ? (
          <iframe src={src} title={file.name} className="h-[75vh] w-full" />
        ) : text !== null ? (
          ext === "csv" ? <CsvPreview text={text} /> : <pre className="max-h-[70vh] overflow-auto whitespace-pre-wrap break-words p-5 text-sm leading-relaxed">{text}</pre>
        ) : (
          <div className="flex flex-col items-center gap-3 p-12 text-center">
            <FileIcon mime={file.mimeType} name={file.name} size={64} />
            <p className="text-sm text-muted">Pas d’aperçu pour ce type de fichier. Téléchargez-le pour l’ouvrir sur votre poste.</p>
          </div>
        )}
      </div>

      {canDelete && (
        <div className="mt-6 flex justify-end">
          <ConfirmAction action={async () => { "use server"; await deleteFile(file.id); const { redirect } = await import("next/navigation"); redirect(`/t/${file.team.slug}/${file.channel.slug}`); }} confirmText={`Supprimer « ${file.name} » ?`}>
            Supprimer le fichier
          </ConfirmAction>
        </div>
      )}
    </div>
  );
}

export default function Page({ params }: PageProps<"/files/[id]">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Preview params={params} />
    </Suspense>
  );
}
