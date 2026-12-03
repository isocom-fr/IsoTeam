import Link from "next/link";
import { createTeam } from "@/lib/actions";
import { ActionForm, SubmitButton } from "@/components/client/forms";
import { IconBack } from "@/components/icons";
import { TeamFields } from "@/components/team-fields";

export const metadata = { title: "New team" };

export default function NewTeamPage() {
  return (
    <div className="mx-auto w-full max-w-xl p-4 sm:p-8">
      <Link href="/teams" className="mb-4 inline-flex items-center gap-1 text-sm text-muted hover:text-text"><IconBack width={16} height={16} /> Teams</Link>
      <h1 className="font-display text-3xl font-bold text-ink">Start a team</h1>
      <p className="mb-6 mt-1 text-sm text-muted">You&apos;ll be the owner. A General channel is created for you.</p>
      <ActionForm action={createTeam} className="card space-y-5 p-5 sm:p-6">
        <TeamFields />
        <div className="flex justify-end gap-2">
          <Link href="/teams" className="btn btn-ghost">Cancel</Link>
          <SubmitButton pendingText="Creating…">Create team</SubmitButton>
        </div>
      </ActionForm>
    </div>
  );
}
