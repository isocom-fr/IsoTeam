import Link from "next/link";
import { Suspense } from "react";
import { requireUser } from "@/lib/session";
import { loadSaved } from "@/lib/saved";
import { Avatar, EmptyState, PageSkeleton } from "@/components/ui";
import { LocalTime } from "@/components/client/misc";
import { UnsaveButton } from "@/components/client/saved";

export const metadata = { title: "Éléments enregistrés" };

async function Saved() {
  const user = await requireUser();
  const rows = await loadSaved(user);
  return (
    <div className="mx-auto w-full max-w-3xl p-4 sm:p-8">
      <h1 className="mb-1 font-display text-xl font-bold text-navy">Éléments enregistrés</h1>
      <p className="mb-6 text-sm text-muted">Les messages que vous avez enregistrés avec « … › Enregistrer ce message ». Vous seul les voyez.</p>
      {rows.length === 0 ? (
        <EmptyState title="Aucun élément enregistré">Ouvrez le menu « … » d’un message et choisissez « Enregistrer ce message » pour le retrouver ici.</EmptyState>
      ) : (
        <ul className="space-y-2">
          {rows.map((r) => (
            <li key={r.key} className="flex gap-3 rounded-lg bg-white p-3 shadow-[0_1px_3px_rgba(0,0,0,0.1)]">
              <Avatar id={r.author.id} name={r.author.name} color={r.author.avatarColor} size={32} />
              <Link href={r.href} className="min-w-0 flex-1">
                <span className="flex items-baseline justify-between gap-2">
                  <span className="truncate text-[13px] font-semibold">{r.author.name}</span>
                  <span className="shrink-0 text-[11.5px] text-muted"><LocalTime iso={r.at.toISOString()} mode="list" /></span>
                </span>
                <span className="line-clamp-3 text-[13.5px]">{r.text}</span>
                <span className="block truncate text-[11.5px] text-muted">{r.where}</span>
              </Link>
              <UnsaveButton kind={r.kind} id={r.id} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export default function SavedPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Saved />
    </Suspense>
  );
}
