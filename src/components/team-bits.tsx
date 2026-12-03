import Link from "next/link";
import { joinTeam } from "@/lib/actions";
import { IconBack } from "@/components/icons";
import { SubmitButton } from "@/components/client/forms";

/** Banner shown to non-members previewing a public team. */
export function JoinBanner({ teamId, teamName }: { teamId: string; teamName: string }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-ember/30 bg-ember-soft px-4 py-2.5 text-sm">
      <span>You&apos;re previewing <strong>{teamName}</strong>. Join to post and share files.</span>
      <form action={joinTeam.bind(null, teamId)}>
        <SubmitButton className="btn btn-primary py-1.5" pendingText="Joining…">Join team</SubmitButton>
      </form>
    </div>
  );
}

/** Mobile-only link back to the team overview (where the channel list lives on small screens). */
export function MobileBack({ href, label }: { href: string; label: string }) {
  return (
    <Link href={href} className="-ml-1 mr-1 inline-flex items-center rounded p-1 text-muted hover:bg-black/5 md:hidden" aria-label={`Back to ${label}`}>
      <IconBack width={20} height={20} />
    </Link>
  );
}
