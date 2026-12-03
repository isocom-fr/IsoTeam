import Link from "next/link";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { createChannel } from "@/lib/actions";
import { getTeamForUser, requireUser } from "@/lib/session";
import { PageSkeleton } from "@/components/ui";
import { IconBack } from "@/components/icons";
import { ActionForm, SubmitButton } from "@/components/client/forms";

async function NewChannel({ params }: { params: Promise<{ team: string }> }) {
  const { team: slug } = await params;
  const user = await requireUser();
  const { team, membership } = await getTeamForUser(slug, user.id);
  if (!membership) notFound();
  return (
    <div className="mx-auto w-full max-w-xl p-4 sm:p-8">
      <Link href={`/t/${team.slug}`} className="mb-4 inline-flex items-center gap-1 text-sm text-muted hover:text-text"><IconBack width={16} height={16} /> {team.name}</Link>
      <h1 className="font-display text-3xl font-bold text-ink">New channel</h1>
      <p className="mb-6 mt-1 text-sm text-muted">Channels keep conversations about one topic together. Everyone in {team.name} can see them.</p>
      <ActionForm action={createChannel.bind(null, team.id)} className="card space-y-5 p-5 sm:p-6">
        <div>
          <label className="label" htmlFor="name">Channel name</label>
          <input className="input" id="name" name="name" required maxLength={40} placeholder="e.g. launch-planning" />
        </div>
        <div>
          <label className="label" htmlFor="description">Description <span className="font-normal text-muted">(optional)</span></label>
          <textarea className="input min-h-20" id="description" name="description" maxLength={200} placeholder="What's this channel about?" />
        </div>
        <div className="flex justify-end gap-2">
          <Link href={`/t/${team.slug}`} className="btn btn-ghost">Cancel</Link>
          <SubmitButton pendingText="Creating…">Create channel</SubmitButton>
        </div>
      </ActionForm>
    </div>
  );
}

export default function Page({ params }: PageProps<"/t/[team]/new-channel">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <NewChannel params={params} />
    </Suspense>
  );
}
