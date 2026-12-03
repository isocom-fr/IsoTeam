import Link from "next/link";
import { EmptyState } from "@/components/ui";

export default function ConversationsHome() {
  return (
    <div className="flex flex-1 items-center justify-center bg-paper p-6">
      <EmptyState
        title="Vos conversations"
        action={<Link href="/conversations/new" className="btn btn-primary">Nouvelle conversation</Link>}
      >
        Échangez en privé avec un collègue ou un petit groupe, en dehors des canaux d’équipe.
      </EmptyState>
    </div>
  );
}
