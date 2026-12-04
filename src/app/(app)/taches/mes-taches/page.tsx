import { Suspense } from "react";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/session";
import { ensurePersonalProject } from "@/lib/tasks";
import { PageSkeleton } from "@/components/ui";

/** « Mes tâches » : projet personnel, créé à la première visite. */
async function Go(): Promise<never> {
  const user = await requireUser();
  const p = await ensurePersonalProject(user);
  redirect(`/taches/b/${p.boards[0].id}`);
}

export default function Page() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Go />
    </Suspense>
  );
}
