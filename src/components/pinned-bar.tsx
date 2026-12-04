import Link from "next/link";

export type PinnedItem = { id: string; href: string; author: string; text: string };

/** Bandeau « Épinglé » en haut d'un canal ou d'une conversation : le plus récent, puis la liste complète. */
export function PinnedBar({ items }: { items: PinnedItem[] }) {
  if (items.length === 0) return null;
  const [first, ...rest] = items;
  return (
    <details className="group shrink-0 border-b border-line bg-white">
      <summary className="flex cursor-pointer list-none items-center gap-2 px-3 py-1.5 text-[13px] sm:px-5 [&::-webkit-details-marker]:hidden">
        <span aria-hidden="true">📌</span>
        <span className="font-semibold text-navy">Épinglé{items.length > 1 ? ` (${items.length})` : ""}</span>
        <span className="min-w-0 flex-1 truncate text-muted">{first.author} : {first.text}</span>
        <span className="shrink-0 text-xs text-navy group-open:hidden">Afficher</span>
        <span className="hidden shrink-0 text-xs text-navy group-open:inline">Masquer</span>
      </summary>
      <ul className="max-h-56 overflow-y-auto border-t border-line px-3 py-1 sm:px-5">
        {[first, ...rest].map((p) => (
          <li key={p.id}>
            <Link href={p.href} className="block truncate rounded px-1 py-1.5 text-[13px] hover:bg-paper">
              <span className="font-semibold">{p.author}</span> <span className="text-muted">{p.text}</span>
            </Link>
          </li>
        ))}
      </ul>
    </details>
  );
}
