import Link from "next/link";
import { Suspense } from "react";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { IconBack } from "@/components/icons";
import { NewConversationForm } from "@/components/client/chat-composer";
import { PageSkeleton } from "@/components/ui";

async function NewConversation({ searchParams }: { searchParams: PageProps<"/conversations/new">["searchParams"] }) {
  const sp = await searchParams;
  const user = await requireUser();
  const users = await db.user.findMany({ where: { id: { not: user.id }, active: true }, orderBy: { name: "asc" } });
  // Comme dans Teams, on peut s'écrire à soi-même (notes, liens, fichiers) : on apparaît en tête de la liste.
  const people = [
    { id: user.id, name: `${user.name} (vous)`, color: user.avatarColor, title: user.title },
    ...users.map((u) => ({ id: u.id, name: u.name, color: u.avatarColor, title: u.title })),
  ];
  const avec = typeof sp.avec === "string" ? sp.avec : null;
  const initial = people.filter((p) => p.id === avec);
  return (
    <>
      <div className="flex h-14 shrink-0 items-center gap-2 border-b border-line bg-white px-3 sm:px-6">
        <Link href="/conversations" className="rounded p-1 text-muted hover:bg-black/5 md:hidden" aria-label="Retour aux conversations"><IconBack width={20} height={20} /></Link>
        <h2 className="font-display text-base font-semibold">Nouveau message</h2>
      </div>
      <NewConversationForm people={people} initial={initial} selfId={user.id} />
    </>
  );
}

export default function Page(props: PageProps<"/conversations/new">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <NewConversation {...props} />
    </Suspense>
  );
}
