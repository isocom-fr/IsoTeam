import { Suspense } from "react";
import { Tabs } from "@/components/client/nav";

export default function AgentsLayout({ children }: { children: React.ReactNode }) {
  return (
    <div>
      <div className="mx-auto max-w-5xl px-4 pt-4 sm:px-8">
        <Suspense fallback={<div className="h-11" />}>
          <Tabs tabs={[{ href: "/admin/agents", label: "Réglages et accès" }, { href: "/admin/agents/journal", label: "Journal des appels" }]} />
        </Suspense>
      </div>
      {children}
    </div>
  );
}
