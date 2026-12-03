import { Suspense } from "react";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { formatBytes } from "@/lib/utils";
import { EmptyState, PageSkeleton } from "@/components/ui";
import { FileFilters, FileTable, typeWhere } from "@/components/file-table";

export const metadata = { title: "Fichiers" };

async function AllFiles({ searchParams }: { searchParams: PageProps<"/files">["searchParams"] }) {
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q.trim() : "";
  const type = typeof sp.type === "string" ? sp.type : "";
  const user = await requireUser();
  const memberships = await db.membership.findMany({ where: { userId: user.id } });
  const teamIds = memberships.map((m) => m.teamId);
  const [files, mine] = await Promise.all([
    db.file.findMany({
      where: { teamId: { in: teamIds }, ...(q ? { name: { contains: q, mode: "insensitive" } } : {}), ...typeWhere(type) },
      orderBy: { createdAt: "desc" },
      take: 200,
      include: { uploader: true, channel: true, team: true },
    }),
    db.file.aggregate({ where: { uploaderId: user.id }, _count: true, _sum: { size: true } }),
  ]);

  return (
    <div className="mx-auto w-full max-w-6xl p-4 sm:p-8">
      <h1 className="font-display text-2xl font-bold text-navy">Fichiers</h1>
      <p className="mb-5 mt-1 text-sm text-muted">
        Les fichiers récents de vos {teamIds.length} équipes. Vous en avez partagé {mine._count} ({formatBytes(mine._sum.size ?? 0)}).
      </p>
      <div className="mb-4"><FileFilters q={q} type={type} action="/files" /></div>
      {files.length === 0 ? (
        <EmptyState title={q || type ? "Aucun fichier ne correspond" : "Rien de partagé pour l’instant"}>
          {q || type ? "Essayez une autre recherche." : "Les fichiers publiés dans vos équipes apparaîtront ici."}
        </EmptyState>
      ) : (
        <FileTable files={files} viewerId={user.id} ownerTeamIds={memberships.filter((m) => m.role === "OWNER").map((m) => m.teamId)} showLocation="team" />
      )}
    </div>
  );
}

export default function FilesPage(props: PageProps<"/files">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <AllFiles searchParams={props.searchParams} />
    </Suspense>
  );
}
