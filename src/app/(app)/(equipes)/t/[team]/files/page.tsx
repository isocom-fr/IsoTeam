import { Suspense } from "react";
import { redirect } from "next/navigation";
import { PageSkeleton } from "@/components/ui";

/** Ancienne page des fichiers d'une équipe : retirée (gestion des fichiers dans Administration). */
async function Go({ params }: { params: PageProps<"/t/[team]/files">["params"] }): Promise<never> {
  const { team } = await params;
  redirect(`/t/${team}`);
}

export default function Page({ params }: PageProps<"/t/[team]/files">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Go params={params} />
    </Suspense>
  );
}
