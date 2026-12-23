import Link from "next/link";
import { EmptyState } from "@/components/ui";

export default function ConversationsHome() {
  return (
    <div className="flex flex-1 items-center justify-center bg-canvas p-6">
      <EmptyState
        title="Vos conversations"
        action={<Link href="/conversations/new" className="btn btn-primary">Nouveau message</Link>}
      >
        Messages directs avec un collègue ou un petit groupe.
      </EmptyState>
    </div>
  );
}
