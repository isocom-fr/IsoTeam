import { Suspense } from "react";
import { db } from "@/lib/db";
import { getTeamForUser, requireUser } from "@/lib/session";
import { EmptyState, PageSkeleton } from "@/components/ui";
import { FileFilters, FileTable, typeWhere } from "@/components/file-table";
import { JoinBanner, MobileBack } from "@/components/team-bits";

async function TeamFiles({ params, searchParams }: PageProps<"/t/[team]/files">) {
  const { team: slug } = await params;
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q.trim() : "";
  const type = typeof sp.type === "string" ? sp.type : "";
  const user = await requireUser();
  const { team, membership } = await getTeamForUser(slug, user.id);
  const files = await db.file.findMany({
    where: { teamId: team.id, ...(q ? { name: { contains: q, mode: "insensitive" } } : {}), ...typeWhere(type) },
    orderBy: { createdAt: "desc" },
    include: { uploader: true, channel: true, team: true },
  });
  return (
    <>
      {!membership && <JoinBanner teamId={team.id} teamName={team.name} />}
      <div className="mx-auto w-full max-w-6xl p-4 sm:p-8">
        <div className="mb-1 flex items-center gap-1">
          <MobileBack href={`/t/${team.slug}`} label={team.name} />
          <h1 className="font-display text-2xl font-bold text-ink sm:text-3xl">Team files</h1>
        </div>
        <p className="mb-5 text-sm text-muted">Everything shared across {team.name}&apos;s channels. Upload from a channel&apos;s Files tab.</p>
        <div className="mb-4"><FileFilters q={q} type={type} action={`/t/${team.slug}/files`} /></div>
        {files.length === 0 ? (
          <EmptyState title={q || type ? "No files match" : "No files yet"}>{q || type ? "Try a different name or type." : "Files posted in any channel will collect here."}</EmptyState>
        ) : (
          <FileTable files={files} viewerId={user.id} ownerTeamIds={membership?.role === "OWNER" ? [team.id] : []} showLocation="channel" />
        )}
      </div>
    </>
  );
}

export default function Page(props: PageProps<"/t/[team]/files">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <TeamFiles {...props} />
    </Suspense>
  );
}
