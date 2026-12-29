import Link from "next/link";
import { joinTeam } from "@/lib/actions";
import { IconBack } from "@/components/icons";
import { SubmitButton, SafeForm } from "@/components/client/forms";

/** Bandeau pour un non-membre qui consulte une équipe publique. */
export function JoinBanner({ teamId, teamName }: { teamId: string; teamName: string }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-coral/30 bg-coral-50 px-4 py-2 text-sm">
      <span>Vous consultez <strong>{teamName}</strong> sans en être membre. Rejoignez l’équipe pour publier et partager des fichiers.</span>
      <SafeForm action={joinTeam.bind(null, teamId)}>
        <SubmitButton className="btn btn-primary py-1" pendingText="…">Rejoindre</SubmitButton>
      </SafeForm>
    </div>
  );
}

/** Lien retour (mobile uniquement) vers la vue de l’équipe, qui liste les canaux. */
export function MobileBack({ href, label }: { href: string; label: string }) {
  return (
    <Link href={href} className="-ml-1 inline-flex items-center rounded p-1 text-muted hover:bg-black/5 md:hidden" aria-label={`Retour à ${label}`}>
      <IconBack width={20} height={20} />
    </Link>
  );
}
