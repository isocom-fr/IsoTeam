import { Suspense } from "react";
import { PageSkeleton } from "@/components/ui";
import { ConversationView } from "@/components/conversation-view";

async function Conversation({ params, searchParams }: PageProps<"/conversations/[id]">) {
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  // ?m=<message> : message à mettre en évidence (lien d'un rappel).
  const str = (v: unknown) => (typeof v === "string" ? v : undefined);
  return <ConversationView id={id} focusId={str(sp.m) ?? null} range={{ depuis: str(sp.depuis), jusqua: str(sp.jusqua) }} details={sp.details === "1"} />;
}

export default function Page(props: PageProps<"/conversations/[id]">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Conversation {...props} />
    </Suspense>
  );
}
