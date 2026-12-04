import { Suspense } from "react";
import { PageSkeleton } from "@/components/ui";
import { ConversationView } from "@/components/conversation-view";

async function Conversation({ params }: { params: PageProps<"/conversations/[id]">["params"] }) {
  const { id } = await params;
  return <ConversationView id={id} />;
}

export default function Page(props: PageProps<"/conversations/[id]">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Conversation {...props} />
    </Suspense>
  );
}
