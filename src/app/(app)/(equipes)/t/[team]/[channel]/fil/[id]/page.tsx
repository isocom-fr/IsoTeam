import { Suspense } from "react";
import { requireUser } from "@/lib/session";
import { PageSkeleton } from "@/components/ui";
import { ThreadView } from "@/components/thread-view";

async function Thread({ params }: { params: Promise<{ team: string; channel: string; id: string }> }) {
  const { team, channel, id } = await params;
  const user = await requireUser();
  return <ThreadView threadId={id} viewerId={user.id} backHref={`/t/${team}/${channel}`} backLabel="Retour au canal" />;
}

export default function ThreadPage({ params }: PageProps<"/t/[team]/[channel]/fil/[id]">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Thread params={params} />
    </Suspense>
  );
}
