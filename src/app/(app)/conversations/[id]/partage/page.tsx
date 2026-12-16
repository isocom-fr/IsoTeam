import { Suspense } from "react";
import { PageSkeleton } from "@/components/ui";
import { ConversationView } from "@/components/conversation-view";
import type { SharedType } from "@/components/conversation-shared";

export const metadata = { title: "Partagé" };

/** Onglet « Partagé » d'une conversation (lot D3) : ?type=fichiers|liens|medias, ?q=mot clé. */
async function Shared({ params, searchParams }: PageProps<"/conversations/[id]/partage">) {
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const type: SharedType = sp.type === "fichiers" || sp.type === "liens" || sp.type === "medias" ? sp.type : "recents";
  const q = typeof sp.q === "string" ? sp.q.trim().slice(0, 100) : "";
  return <ConversationView id={id} tab="partage" shared={{ type, q }} />;
}

export default function Page(props: PageProps<"/conversations/[id]/partage">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Shared {...props} />
    </Suspense>
  );
}
