import Link from "next/link";
import { LogoMark } from "@/components/logo";

export default function NotFound() {
  return (
    <div className="flex min-h-[60vh] flex-1 flex-col items-center justify-center gap-3 p-8 text-center">
      <LogoMark size={44} />
      <h1 className="font-display text-2xl font-bold text-ink">Nothing under this roof</h1>
      <p className="max-w-sm text-sm text-muted">The page doesn&apos;t exist, or it belongs to a private team you&apos;re not in.</p>
      <Link href="/teams" className="btn btn-primary mt-2">Back to your teams</Link>
    </div>
  );
}
