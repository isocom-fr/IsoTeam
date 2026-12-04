import { Suspense } from "react";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/session";
import { PageSkeleton } from "@/components/ui";

/** La liste des fichiers est désormais dans l'administration (purge des fichiers lourds). */
async function Go(): Promise<never> {
  const user = await requireUser();
  redirect(user.role === "ADMIN" ? "/admin/fichiers" : "/teams");
}

export default function Page() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Go />
    </Suspense>
  );
}
