import { Suspense } from "react";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { getProjectAccess, visibleBoardsWhere } from "@/lib/tasks";
import { PageSkeleton } from "@/components/ui";

/** Un projet ouvre son premier tableau visible ; sans tableau, ses paramètres. */
async function Go({ params }: { params: PageProps<"/taches/p/[id]">["params"] }): Promise<never> {
  const { id } = await params;
  const user = await requireUser();
  const { manager } = await getProjectAccess(id, user);
  const board = await db.taskBoard.findFirst({ where: { projectId: id, ...visibleBoardsWhere(user.id, manager) }, orderBy: { position: "asc" } });
  redirect(board ? `/taches/b/${board.id}` : `/taches/p/${id}/parametres`);
}

export default function Page({ params }: PageProps<"/taches/p/[id]">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Go params={params} />
    </Suspense>
  );
}
