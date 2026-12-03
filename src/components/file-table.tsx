import Link from "next/link";
import { deleteFile } from "@/lib/actions";
import { formatBytes, timeAgo } from "@/lib/utils";
import { Avatar, FileIcon } from "@/components/ui";
import { IconDownload, IconTrash } from "@/components/icons";
import { ConfirmAction } from "@/components/client/forms";

export type FileRowData = {
  id: string;
  name: string;
  mimeType: string;
  size: number;
  createdAt: Date;
  uploaderId: string;
  teamId: string;
  uploader: { name: string; avatarColor: string };
  channel: { name: string; slug: string; isDefault: boolean };
  team: { name: string; slug: string };
};

export function FileTable({
  files,
  viewerId,
  ownerTeamIds,
  showLocation = "none",
}: {
  files: FileRowData[];
  viewerId: string;
  ownerTeamIds: string[];
  showLocation?: "none" | "channel" | "team";
}) {
  return (
    <div className="overflow-hidden rounded-lg border border-line bg-white">
      <table className="w-full text-left text-sm">
        <thead className="border-b border-line bg-paper/60 text-xs uppercase tracking-wider text-muted">
          <tr>
            <th className="px-4 py-2.5 font-semibold">Nom</th>
            {showLocation !== "none" && <th className="hidden px-4 py-2.5 font-semibold lg:table-cell">Emplacement</th>}
            <th className="hidden px-4 py-2.5 font-semibold md:table-cell">Partagé par</th>
            <th className="hidden px-4 py-2.5 font-semibold sm:table-cell">Modifié</th>
            <th className="hidden px-4 py-2.5 text-right font-semibold sm:table-cell">Taille</th>
            <th className="w-20 px-2 py-2.5"><span className="sr-only">Actions</span></th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {files.map((f) => {
            const canDelete = f.uploaderId === viewerId || ownerTeamIds.includes(f.teamId);
            const isImage = f.mimeType.startsWith("image/");
            return (
              <tr key={f.id} className="group hover:bg-paper/60">
                <td className="max-w-0 px-4 py-2.5">
                  <Link href={`/files/${f.id}`} className="flex items-center gap-3">
                    {isImage ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={`/api/files/${f.id}`} alt="" loading="lazy" className="h-9 w-9 shrink-0 rounded-md border border-line object-cover" />
                    ) : (
                      <FileIcon mime={f.mimeType} name={f.name} />
                    )}
                    <span className="min-w-0">
                      <span className="block truncate font-medium group-hover:text-brand">{f.name}</span>
                      <span className="block truncate text-xs text-muted sm:hidden">
                        {timeAgo(f.createdAt)} · {formatBytes(f.size)}
                        {showLocation === "team" ? ` · ${f.team.name}` : showLocation === "channel" ? ` · ${f.channel.isDefault ? "Général" : f.channel.name}` : ""}
                      </span>
                    </span>
                  </Link>
                </td>
                {showLocation !== "none" && (
                  <td className="hidden max-w-0 truncate px-4 py-2.5 text-muted lg:table-cell">
                    <Link className="hover:text-brand" href={`/t/${f.team.slug}/${f.channel.slug}/files`}>
                      {showLocation === "team" ? `${f.team.name} › ` : ""}{f.channel.isDefault ? "Général" : f.channel.name}
                    </Link>
                  </td>
                )}
                <td className="hidden px-4 py-2.5 md:table-cell">
                  <span className="flex items-center gap-2">
                    <Avatar name={f.uploader.name} color={f.uploader.avatarColor} size={22} />
                    <span className="truncate">{f.uploader.name}</span>
                  </span>
                </td>
                <td className="hidden whitespace-nowrap px-4 py-2.5 text-muted sm:table-cell">{timeAgo(f.createdAt)}</td>
                <td className="hidden whitespace-nowrap px-4 py-2.5 text-right text-muted sm:table-cell">{formatBytes(f.size)}</td>
                <td className="px-2 py-2.5">
                  <div className="flex items-center justify-end gap-0.5">
                    <a href={`/api/files/${f.id}?download=1`} className="rounded p-1.5 text-muted hover:bg-black/5 hover:text-text" aria-label={`Télécharger ${f.name}`} title="Télécharger">
                      <IconDownload width={16} height={16} />
                    </a>
                    {canDelete && (
                      <ConfirmAction action={deleteFile.bind(null, f.id)} confirmText={`Supprimer « ${f.name} » ? Cette action est définitive.`} className="rounded p-1.5 text-muted hover:bg-red-50 hover:text-red-700">
                        <IconTrash width={16} height={16} />
                        <span className="sr-only">Supprimer {f.name}</span>
                      </ConfirmAction>
                    )}
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

const TYPES = [
  ["", "Tous les types"],
  ["image", "Images"],
  ["pdf", "PDF"],
  ["doc", "Documents"],
  ["sheet", "Tableurs"],
] as const;

export function FileFilters({ q, type, action }: { q: string; type: string; action: string }) {
  return (
    <form action={action} className="flex flex-wrap gap-2">
      <label className="sr-only" htmlFor="q">Rechercher un fichier</label>
      <input id="q" name="q" defaultValue={q} placeholder="Rechercher par nom de fichier…" className="input max-w-xs flex-1" />
      <label className="sr-only" htmlFor="type">Type de fichier</label>
      <select id="type" name="type" defaultValue={type} className="input !w-auto">
        {TYPES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
      </select>
      <button className="btn btn-outline">Filtrer</button>
    </form>
  );
}

/** Prisma where-fragment for the type filter above. */
export function typeWhere(type: string) {
  switch (type) {
    case "image":
      return { mimeType: { startsWith: "image/" } };
    case "pdf":
      return { mimeType: "application/pdf" };
    case "sheet":
      return { OR: [{ name: { endsWith: ".csv" } }, { name: { endsWith: ".xlsx" } }, { mimeType: { contains: "spreadsheet" } }] };
    case "doc":
      return { OR: [{ mimeType: { startsWith: "text/" } }, { name: { endsWith: ".docx" } }, { name: { endsWith: ".md" } }] };
    default:
      return {};
  }
}
