import Link from "next/link";
import { LogoMark } from "@/components/logo";

export default function NotFound() {
  return (
    <div className="flex min-h-[60vh] flex-1 flex-col items-center justify-center gap-3 p-8 text-center">
      <LogoMark size={44} />
      <h1 className="font-display text-xl font-bold text-navy">Page introuvable</h1>
      <p className="max-w-sm text-sm text-muted">Cette page n’existe pas, ou elle appartient à une équipe privée dont vous n’êtes pas membre.</p>
      <Link href="/teams" className="btn btn-primary mt-2">Retour à mes équipes</Link>
    </div>
  );
}
