import { Suspense } from "react";
import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/session";
import { formatParis } from "@/lib/utils";
import { getMcpSettings, mcpUrl, onePerGrant, visibleTokensWhere } from "@/lib/mcp/core";
import { isMcpOwner } from "@/lib/mcp/owner";
import { mcpSetExclusions } from "@/lib/mcp-admin-actions";
import { McpAccessControls, McpRevokeTokenButton, McpSwitch } from "@/components/client/mcp-admin";
import { SubmitButton, SafeForm } from "@/components/client/forms";
import { PageSkeleton } from "@/components/ui";

export const metadata = { title: "Agents IA (MCP) · Administration" };

const day = (d: Date) => formatParis(d, { day: "numeric", month: "short", year: "numeric" });

async function Agents() {
  const owner = isMcpOwner((await requireAdmin()).email);
  const [settings, users, tokens, teams] = await Promise.all([
    getMcpSettings(),
    db.user.findMany({ where: { active: true, deletedAt: null }, orderBy: { name: "asc" }, select: { id: true, name: true, title: true, mcpAccess: true } }),
    db.mcpToken.findMany({ where: visibleTokensWhere(), orderBy: { createdAt: "desc" }, select: { id: true, userId: true, grantId: true, name: true, kind: true, lastUsedAt: true, expiresAt: true, createdAt: true } }),
    db.team.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true, channels: { orderBy: { name: "asc" }, select: { id: true, name: true } } } }),
  ]);
  const byUser = new Map<string, typeof tokens>();
  for (const t of tokens) byUser.set(t.userId, [...(byUser.get(t.userId) ?? []), t]);
  const granted = users.filter((u) => u.mcpAccess && !u.mcpAccess.revokedAt);
  const others = users.filter((u) => !u.mcpAccess || u.mcpAccess.revokedAt);

  return (
    <div className="mx-auto max-w-5xl space-y-5 p-4 sm:p-8">
      <section className="card flex items-start justify-between gap-4 p-5">
        <div className="space-y-1">
          <h3 className="font-semibold">Agents IA (MCP)</h3>
          <p className="text-sm text-muted">
            Permet à un assistant IA (Claude Code, Claude.ai) de lire les conversations, canaux et tâches d’une personne autorisée, avec exactement ses droits dans IsoTeams. L’agent ne publie jamais seul : il propose, la personne valide. Aucun accès à l’administration.
          </p>
          <p className="text-xs text-muted">Adresse du serveur : <code className="rounded bg-panel px-1">{mcpUrl()}</code> · {settings.enabled ? "ouvert aux personnes autorisées" : "coupé : le serveur répond 404 à tout le monde"}</p>
        </div>
        {(owner || settings.enabled) && <McpSwitch enabled={settings.enabled} />}
      </section>
      {!owner && (
        <p className="rounded-md bg-amber-50 p-3 text-sm text-amber-800">
          Seul le responsable des agents IA peut ouvrir l’accès, autoriser une personne ou lui donner des droits. Vous pouvez couper, retirer, révoquer et exclure.
        </p>
      )}

      <section className="card space-y-3 p-5">
        <div>
          <h3 className="font-semibold">Personnes autorisées ({granted.length})</h3>
          <p className="text-sm text-muted">Retirer l’accès révoque immédiatement tous les jetons de la personne. Désactiver ou supprimer un compte fait de même.</p>
        </div>
        {granted.length === 0 && <p className="text-sm text-muted">Personne pour l’instant.</p>}
        <ul className="divide-y divide-line">
          {granted.map((u) => (
            <li key={u.id} className="space-y-2 py-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="font-medium">{u.name}</p>
                  <p className="text-xs text-muted">
                    Autorisé le {day(u.mcpAccess!.grantedAt)} · {u.mcpAccess!.warningAcceptedAt ? "avertissement accepté" : "avertissement non encore accepté"} · conversations :{" "}
                    {u.mcpAccess!.visibility === "all" ? "toutes" : u.mcpAccess!.visibility === "selection" ? "sélection" : "aucune"}
                  </p>
                </div>
                <McpAccessControls userId={u.id} name={u.name} granted owner={owner} canPropose={u.mcpAccess!.canPropose} canManageTasks={u.mcpAccess!.canManageTasks} />
              </div>
              {(byUser.get(u.id) ?? []).length > 0 && (
                <ul className="space-y-1 rounded-md bg-panel p-2 text-sm">
                  {onePerGrant(byUser.get(u.id)!).map((t) => (
                    <li key={t.id} className="flex flex-wrap items-center justify-between gap-2">
                      <span>
                        {t.name} <span className="text-xs text-muted">({t.kind === "personal" ? "jeton personnel" : "connexion Claude"} · créé le {day(t.createdAt)} · expire le {day(t.expiresAt)} · {t.lastUsedAt ? `utilisé le ${day(t.lastUsedAt)}` : "jamais utilisé"})</span>
                      </span>
                      <McpRevokeTokenButton tokenId={t.id} label={t.name} />
                    </li>
                  ))}
                </ul>
              )}
            </li>
          ))}
        </ul>
        {owner && others.length > 0 && (
          <details className="rounded-lg border border-line p-3">
            <summary className="cursor-pointer text-sm font-medium">Autoriser une personne ({others.length} comptes actifs non autorisés)</summary>
            <ul className="mt-2 divide-y divide-line">
              {others.map((u) => (
                <li key={u.id} className="flex items-center justify-between gap-2 py-2">
                  <span className="text-sm">{u.name}{u.title ? <span className="text-muted"> · {u.title}</span> : null}</span>
                  <McpAccessControls userId={u.id} name={u.name} granted={false} owner canPropose={false} canManageTasks={false} />
                </li>
              ))}
            </ul>
          </details>
        )}
      </section>

      <section className="card space-y-3 p-5">
        <div>
          <h3 className="font-semibold">Équipes et canaux exclus</h3>
          <p className="text-sm text-muted">Jamais visibles par un agent, pour tout le monde, par aucun outil (recherche comprise). Exclure une équipe exclut tous ses canaux.</p>
        </div>
        <SafeForm action={mcpSetExclusions} className="space-y-2">
          <div className="max-h-96 space-y-1 overflow-y-auto rounded-md border border-line p-2">
            {teams.map((t) => (
              <details key={t.id} open={settings.excludedTeamIds.includes(t.id) || t.channels.some((c) => settings.excludedChannelIds.includes(c.id))}>
                <summary className="cursor-pointer py-1 text-sm">
                  <label className="inline-flex items-center gap-1.5 font-medium">
                    <input type="checkbox" name="teams" value={t.id} defaultChecked={settings.excludedTeamIds.includes(t.id)} />
                    {t.name} (toute l’équipe)
                  </label>
                </summary>
                <div className="grid gap-1 pb-2 pl-6 sm:grid-cols-2">
                  {t.channels.map((c) => (
                    <label key={c.id} className="flex items-center gap-1.5 text-sm">
                      <input type="checkbox" name="channels" value={c.id} defaultChecked={settings.excludedChannelIds.includes(c.id)} />
                      {c.name}
                    </label>
                  ))}
                </div>
              </details>
            ))}
          </div>
          <div className="flex justify-end">
            <SubmitButton pendingText="Enregistrement…">Enregistrer les exclusions</SubmitButton>
          </div>
        </SafeForm>
      </section>
    </div>
  );
}

export default function Page() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Agents />
    </Suspense>
  );
}
