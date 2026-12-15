import Link from "next/link";
import { Suspense } from "react";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { searchWords } from "@/lib/search-norm";
import { requireAdmin } from "@/lib/session";
import { formatBytes } from "@/lib/utils";
import { EmptyState, PageSkeleton } from "@/components/ui";
import { typeWhere } from "@/lib/file-types";
import { channelLabel } from "@/components/channel-header";
import { AdminFileTable } from "@/components/client/admin-files";

export const metadata = { title: "Fichiers · Administration" };

const SORTS = {
  nom: "Nom",
  emplacement: "Emplacement",
  par: "Partagé par",
  modifie: "Modifié",
  taille: "Taille",
} as const;
type Sort = keyof typeof SORTS;

const SIZES = [
  ["", "Toutes tailles"],
  ["1", "Plus de 1 Mo"],
  ["10", "Plus de 10 Mo"],
  ["50", "Plus de 50 Mo"],
] as const;

const TYPES = [
  ["", "Tous les types"],
  ["image", "Images"],
  ["pdf", "PDF"],
  ["sheet", "Tableurs"],
  ["doc", "Documents"],
] as const;

const LIMIT = 500;

function orderBy(sort: Sort, dir: "asc" | "desc"): Prisma.FileOrderByWithRelationInput[] {
  switch (sort) {
    case "nom":
      return [{ name: dir }];
    case "emplacement":
      return [{ team: { name: dir } }, { channel: { name: dir } }, { name: "asc" }];
    case "par":
      return [{ uploader: { name: dir } }, { createdAt: "desc" }];
    case "taille":
      return [{ size: dir }];
    default:
      return [{ createdAt: dir }];
  }
}

async function AdminFiles({ searchParams }: { searchParams: PageProps<"/admin/fichiers">["searchParams"] }) {
  await requireAdmin();
  const sp = await searchParams;
  const str = (v: unknown) => (typeof v === "string" ? v : "");
  const q = str(sp.q).trim().slice(0, 100);
  const type = str(sp.type);
  const min = SIZES.some(([v]) => v === str(sp.taille)) ? str(sp.taille) : "";
  const sort: Sort = str(sp.tri) in SORTS ? (str(sp.tri) as Sort) : "taille";
  const dir: "asc" | "desc" = str(sp.ordre) === "asc" ? "asc" : "desc";

  const where: Prisma.FileWhereInput = {
    ...(q ? { AND: searchWords(q).map((w) => ({ searchText: { contains: w } })) } : {}),
    ...typeWhere(type),
    ...(min ? { size: { gt: Number(min) * 1024 * 1024 } } : {}),
  };
  const [files, filtered, total] = await Promise.all([
    db.file.findMany({
      where,
      orderBy: orderBy(sort, dir),
      take: LIMIT,
      include: { uploader: { select: { name: true } }, team: { select: { name: true, slug: true } }, channel: { select: { name: true, slug: true, isDefault: true } } },
    }),
    db.file.aggregate({ where, _count: true, _sum: { size: true } }),
    db.file.aggregate({ _count: true, _sum: { size: true } }),
  ]);

  const params = (over: Record<string, string>) => {
    const u = new URLSearchParams({ ...(q ? { q } : {}), ...(type ? { type } : {}), ...(min ? { taille: min } : {}), tri: sort, ordre: dir, ...over });
    return `/admin/fichiers?${u}`;
  };
  const headers = (Object.keys(SORTS) as Sort[]).map((k) => ({
    key: k,
    label: SORTS[k],
    active: k === sort,
    dir,
    href: params({ tri: k, ordre: k === sort ? (dir === "asc" ? "desc" : "asc") : k === "nom" || k === "emplacement" || k === "par" ? "asc" : "desc" }),
  }));

  return (
    <div className="mx-auto max-w-6xl space-y-4 p-4 sm:p-8">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="font-display text-lg font-bold text-navy">Fichiers</h2>
          <p className="text-sm text-muted">
            {total._count} fichiers, {formatBytes(total._sum.size ?? 0)} au total. Supprimer un fichier le retire aussi du message où il a été partagé, définitivement.
          </p>
        </div>
      </div>
      <form action="/admin/fichiers" className="flex flex-wrap gap-2">
        <input type="hidden" name="tri" value={sort} />
        <input type="hidden" name="ordre" value={dir} />
        <label className="sr-only" htmlFor="fq">Rechercher un fichier</label>
        <input id="fq" name="q" defaultValue={q} placeholder="Nom du fichier…" className="input w-full sm:w-auto sm:max-w-xs sm:flex-1" />
        <label className="sr-only" htmlFor="ft">Type</label>
        <select id="ft" name="type" defaultValue={type} className="input !w-auto">
          {TYPES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
        <label className="sr-only" htmlFor="fs">Taille</label>
        <select id="fs" name="taille" defaultValue={min} className="input !w-auto">
          {SIZES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
        <button className="btn btn-outline">Filtrer</button>
        {(q || type || min) && <Link href={`/admin/fichiers?tri=${sort}&ordre=${dir}`} className="btn btn-ghost">Effacer</Link>}
      </form>
      <nav className="flex flex-wrap items-center gap-1 text-sm sm:hidden" aria-label="Trier">
        <span className="text-muted">Trier :</span>
        {headers.map((h) => (
          <Link key={h.key} href={h.href} className={`rounded-full border px-2.5 py-0.5 ${h.active ? "border-navy bg-navy text-white" : "border-line bg-white"}`}>
            {h.label}{h.active ? (h.dir === "asc" ? " ↑" : " ↓") : ""}
          </Link>
        ))}
      </nav>
      {files.length === 0 ? (
        <EmptyState title="Aucun fichier">{q || type || min ? "Aucun fichier ne correspond à ces filtres." : "Aucun fichier n’a encore été partagé."}</EmptyState>
      ) : (
        <AdminFileTable
          headers={headers}
          summary={`${filtered._count} fichier${filtered._count > 1 ? "s" : ""} · ${formatBytes(filtered._sum.size ?? 0)}${filtered._count > LIMIT ? ` (les ${LIMIT} premiers affichés)` : ""}`}
          files={files.map((f) => ({
            id: f.id,
            name: f.name,
            mimeType: f.mimeType,
            size: f.size,
            sizeLabel: formatBytes(f.size),
            at: f.createdAt.toISOString(),
            by: f.uploader.name,
            where: `${f.team.name} › ${channelLabel(f.channel)}`,
            whereHref: `/t/${f.team.slug}/${f.channel.slug}`,
          }))}
        />
      )}
    </div>
  );
}

export default function Page(props: PageProps<"/admin/fichiers">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <AdminFiles searchParams={props.searchParams} />
    </Suspense>
  );
}
