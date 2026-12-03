import { Suspense } from "react";
import { db } from "@/lib/db";
import { formatBytes } from "@/lib/utils";
import { getChannelForUser, requireUser } from "@/lib/session";
import { EmptyState, PageSkeleton } from "@/components/ui";
import { ChannelHeader } from "@/components/channel-header";
import { FileTable } from "@/components/file-table";
import { UploadButton } from "@/components/client/upload-button";

async function ChannelFiles({ params }: { params: Promise<{ team: string; channel: string }> }) {
  const { team: teamSlug, channel: channelSlug } = await params;
  const user = await requireUser();
  const { team, channel, membership } = await getChannelForUser(teamSlug, channelSlug, user.id);
  const files = await db.file.findMany({
    where: { channelId: channel.id },
    orderBy: { createdAt: "desc" },
    include: { uploader: true, channel: true, team: true },
  });
  const total = files.reduce((n, f) => n + f.size, 0);
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <ChannelHeader team={team} channel={channel} isMember={!!membership} />
      <div className="mx-auto w-full max-w-5xl flex-1 p-4 sm:p-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-muted">
            {files.length} {files.length > 1 ? "fichiers" : "fichier"} dans {channel.isDefault ? "Général" : channel.name}
            {total > 0 && ` · ${formatBytes(total)}`}
          </p>
          {membership && <UploadButton channelId={channel.id} />}
        </div>
        {files.length === 0 ? (
          <EmptyState title="Aucun fichier pour l’instant">Les fichiers chargés ici ou joints aux publications du canal apparaîtront dans cette liste.</EmptyState>
        ) : (
          <FileTable files={files} viewerId={user.id} ownerTeamIds={membership?.role === "OWNER" ? [team.id] : []} />
        )}
      </div>
    </div>
  );
}

export default function Page({ params }: PageProps<"/t/[team]/[channel]/files">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <ChannelFiles params={params} />
    </Suspense>
  );
}
