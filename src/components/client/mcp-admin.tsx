"use client";

import { useTransition } from "@/components/client/use-safe-transition";
import { mcpAdminRevokeToken, mcpGrant, mcpRevoke, mcpSetEnabled, mcpSetRights } from "@/lib/mcp-admin-actions";
import { errorText } from "@/lib/user-error";

function run(start: (cb: () => Promise<void>) => void, fn: () => Promise<void>) {
  start(async () => {
    try {
      await fn();
    } catch (e) {
      alert(errorText(e, "Une erreur est survenue."));
    }
  });
}

/** Interrupteur général des agents IA. */
export function McpSwitch({ enabled }: { enabled: boolean }) {
  const [pending, start] = useTransition();
  return (
    <button
      type="button"
      role="switch"
      aria-checked={enabled}
      disabled={pending}
      onClick={() => {
        if (!enabled && !confirm("Ouvrir les agents IA ? Les personnes déjà autorisées retrouvent leur accès et leurs connexions tout de suite ; les autres administrateurs seront prévenus.")) return;
        if (enabled && !confirm("Couper les agents IA pour tout le monde ? Les agents connectés seront refusés immédiatement. C’est une pause : pour fermer un accès pour de bon, retirez la personne.")) return;
        run(start, () => mcpSetEnabled(!enabled));
      }}
      className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition ${enabled ? "bg-brand" : "bg-line"} disabled:opacity-60`}
    >
      <span className={`inline-block h-5 w-5 rounded-full bg-white shadow transition ${enabled ? "translate-x-6" : "translate-x-1"}`} />
      <span className="sr-only">{enabled ? "Activés" : "Coupés"}</span>
    </button>
  );
}

/** Autoriser / retirer une personne et ses droits d'écriture. */
export function McpAccessControls({ userId, name, granted, owner, canPropose, canManageTasks }: { userId: string; name: string; granted: boolean; /** Responsable des agents IA : seul à pouvoir donner un droit */ owner: boolean; canPropose: boolean; canManageTasks: boolean }) {
  const [pending, start] = useTransition();
  if (!granted)
    return (
      <button type="button" disabled={pending} className="btn btn-outline h-8 px-3 text-sm" onClick={() => run(start, () => mcpGrant(userId))}>
        Autoriser
      </button>
    );
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
      <label className="flex items-center gap-1.5 text-sm">
        <input type="checkbox" checked={canPropose} disabled={pending || (!owner && !canPropose)} onChange={(e) => run(start, () => mcpSetRights(userId, { canPropose: e.target.checked }))} />
        Peut proposer des messages
      </label>
      <label className="flex items-center gap-1.5 text-sm">
        <input type="checkbox" checked={canManageTasks} disabled={pending || (!owner && !canManageTasks)} onChange={(e) => run(start, () => mcpSetRights(userId, { canManageTasks: e.target.checked }))} />
        Peut créer et modifier des tâches
      </label>
      <button
        type="button"
        disabled={pending}
        className="btn btn-outline h-8 px-3 text-sm text-red-700"
        onClick={() => confirm(`Retirer l’accès aux agents IA à ${name} ? Tous ses jetons seront révoqués.`) && run(start, () => mcpRevoke(userId))}
      >
        Retirer
      </button>
    </div>
  );
}

export function McpRevokeTokenButton({ tokenId, label }: { tokenId: string; label: string }) {
  const [pending, start] = useTransition();
  return (
    <button type="button" disabled={pending} className="text-xs text-red-700 hover:underline" onClick={() => confirm(`Révoquer le jeton « ${label} » ?`) && run(start, () => mcpAdminRevokeToken(tokenId))}>
      Révoquer
    </button>
  );
}
