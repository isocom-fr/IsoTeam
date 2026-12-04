import { Suspense } from "react";
import { redirect } from "next/navigation";
import { PageSkeleton } from "@/components/ui";

/** L'onglet Fichiers des canaux a été retiré : les fichiers restent visibles dans les messages, la gestion se fait dans Administration. */
async function Go({ params }: { params: PageProps<"/t/[team]/[channel]/files">["params"] }): Promise<never> {
  const { team, channel } = await params;
  redirect(`/t/${team}/${channel}`);
}

export default function Page({ params }: PageProps<"/t/[team]/[channel]/files">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Go params={params} />
    </Suspense>
  );
}
