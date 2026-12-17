import { Suspense } from "react";
import { PanelSkeleton, TeamsPanel } from "@/components/teams-panel";

export default function EquipesLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-0 flex-1">
      <aside className="hidden w-[300px] shrink-0 border-r border-line bg-panel md:block">
        <Suspense fallback={<PanelSkeleton />}>
          <TeamsPanel />
        </Suspense>
      </aside>
      <section className="flex min-w-0 flex-1 flex-col overflow-y-auto">{children}</section>
    </div>
  );
}
