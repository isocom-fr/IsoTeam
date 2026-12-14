import { Suspense } from "react";
import { PageSkeleton } from "@/components/ui";
import { ConversationView } from "@/components/conversation-view";

async function Conversation({ params, searchParams }: PageProps<"/conversations/[id]">) {
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  // ?m=<message> : message à mettre en évidence (lien d'un rappel).
  return <ConversationView id={id} focusId={typeof sp.m === "string" ? sp.m : null} />;
}

export default function Page(props: PageProps<"/conversations/[id]">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Conversation {...props} />
    </Suspense>
  );
}
