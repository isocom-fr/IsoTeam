import { Suspense } from "react";
import { Tabs } from "@/components/client/nav";

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="shrink-0 border-b border-line bg-white px-4 sm:px-8">
        <h1 className="pt-4 font-display text-xl font-bold text-navy">Administration</h1>
        <div className="-mx-2 overflow-x-auto px-2"><Suspense fallback={<div className="h-11" />}>
          <Tabs tabs={[{ href: "/admin", label: "Utilisateurs", match: "/admin/utilisateurs" }, { href: "/admin/equipes", label: "Équipes et accès", match: "/admin/equipes" }, { href: "/admin/groupes", label: "Groupes de mention" }, { href: "/admin/liens", label: "Barre latérale" }, { href: "/admin/fichiers", label: "Fichiers" }, { href: "/admin/notifications", label: "Notifications" }, { href: "/admin/apparence", label: "Apparence" }, { href: "/admin/agents", label: "Agents IA (MCP)", match: "/admin/agents" }, { href: "/admin/journal", label: "Journal" }]} />
        </Suspense></div>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto bg-paper">{children}</div>
    </div>
  );
}
