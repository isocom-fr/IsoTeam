"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { useTransition } from "@/components/client/use-safe-transition";
import { mcpAcceptWarning, mcpCreateToken, mcpRevokeMyToken, mcpSetVisibility, type TokenState } from "@/lib/mcp-account-actions";
import { guarded } from "@/components/client/use-safe-transition";
import { keepValues, SubmitButton } from "@/components/client/forms";

export function AcceptWarningButton() {
  const [pending, start] = useTransition();
  return (
    <button type="button" className="btn btn-primary" disabled={pending} onClick={() => start(() => mcpAcceptWarning())}>
      J’ai compris, continuer
    </button>
  );
}

type Item = { id: string; label: string };

export function VisibilityForm({ visibility, conversations, channels, selectedConversations, selectedChannels }: { visibility: string; conversations: Item[]; channels: Item[]; selectedConversations: string[]; selectedChannels: string[] }) {
  const [mode, setMode] = useState(visibility);
  const [saved, setSaved] = useState(false);
  return (
    <form
      action={async (fd) => {
        await mcpSetVisibility(fd);
        setSaved(true);
      }}
      onChange={() => setSaved(false)}
      onReset={keepValues}
      className="space-y-3"
    >
      <div className="flex flex-wrap gap-4 text-sm">
        {[
          ["all", "Toutes"],
          ["selection", "Sélection"],
          ["none", "Aucune"],
        ].map(([v, l]) => (
          <label key={v} className="flex items-center gap-1.5">
            <input type="radio" name="visibility" value={v} checked={mode === v} onChange={() => setMode(v)} />
            {l}
          </label>
        ))}
      </div>
      <p className="text-xs text-muted">
        {mode === "all" ? "Toutes vos conversations et tous les canaux auxquels vous avez accès, sauf ceux exclus par l’administrateur." : mode === "selection" ? "Seulement les conversations et canaux cochés ci-dessous." : "L’agent ne lit aucune conversation ni aucun canal (les tâches restent accessibles)."}
      </p>
      {mode === "selection" && (
        <div className="grid gap-3 sm:grid-cols-2">
          {[
            ["conversations", "Conversations", conversations, selectedConversations] as const,
            ["channels", "Canaux", channels, selectedChannels] as const,
          ].map(([name, title, items, sel]) => (
            <fieldset key={name} className="rounded-md border border-line p-2">
              <legend className="px-1 text-xs font-semibold">{title}</legend>
              <div className="max-h-64 space-y-1 overflow-y-auto">
                {items.length === 0 && <p className="text-xs text-muted">Aucun.</p>}
                {items.map((it) => (
                  <label key={it.id} className="flex items-center gap-1.5 text-sm">
                    <input type="checkbox" name={name} value={it.id} defaultChecked={sel.includes(it.id)} />
                    <span className="truncate">{it.label}</span>
                  </label>
                ))}
              </div>
            </fieldset>
          ))}
        </div>
      )}
      <div className="flex items-center justify-end gap-3">
        {saved && <span className="text-sm text-brand">Enregistré.</span>}
        <SubmitButton pendingText="Enregistrement…">Enregistrer</SubmitButton>
      </div>
    </form>
  );
}

function Copy({ text }: { text: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      className="btn btn-outline h-8 shrink-0 px-3 text-xs"
      onClick={() => {
        void navigator.clipboard?.writeText(text);
        setDone(true);
      }}
    >
      {done ? "Copié" : "Copier"}
    </button>
  );
}

export function CreateTokenForm() {
  const [state, action] = useActionState<TokenState, FormData>(guarded(mcpCreateToken, (error) => ({ error })), undefined);
  // Next garde la page en mémoire quand on la quitte : le jeton réapparaissait au retour arrière (audit du 28/12/2026).
  const [gone, setGone] = useState<string | undefined>();
  const secret = useRef<string | undefined>(undefined);
  useEffect(() => {
    secret.current = state?.secret;
  });
  useEffect(() => () => setGone(secret.current), []);
  return (
    <div className="space-y-3">
      <form action={action} key={state?.secret ? "cree" : "saisie"} onReset={keepValues} className="flex flex-wrap items-end gap-2">
        <div className="min-w-0 flex-1">
          <label className="label" htmlFor="mcp-token-name">Nom du jeton</label>
          <input id="mcp-token-name" name="name" className="input" placeholder="Claude Code bureau" maxLength={60} required />
        </div>
        <SubmitButton pendingText="Création…">Créer un jeton</SubmitButton>
      </form>
      {state?.error && <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">{state.error}</p>}
      {state?.secret && state.secret !== gone && (
        <div className="space-y-2 rounded-md border border-coral/40 bg-coral/5 p-3 text-sm">
          <p className="font-semibold">Jeton « {state.name} » : copiez-le maintenant, il ne sera plus jamais affiché.</p>
          <div className="flex items-center gap-2">
            <code className="min-w-0 flex-1 break-all rounded bg-white px-2 py-1 text-xs">{state.secret}</code>
            <Copy text={state.secret} />
          </div>
          <p>Pour Claude Code, lancez cette commande dans un terminal :</p>
          <div className="flex items-center gap-2">
            <code className="min-w-0 flex-1 break-all rounded bg-white px-2 py-1 text-xs">{state.command}</code>
            <Copy text={state.command!} />
          </div>
          <p className="text-xs text-muted">Ne collez jamais ce jeton dans une conversation ou un dépôt de code. Valable 90 jours, révocable ci-dessous.</p>
        </div>
      )}
    </div>
  );
}

export function RevokeMyTokenButton({ tokenId, label }: { tokenId: string; label: string }) {
  const [pending, start] = useTransition();
  return (
    <button type="button" disabled={pending} className="text-xs text-red-700 hover:underline" onClick={() => confirm(`Révoquer « ${label} » ? L’agent qui l’utilise sera refusé dès son prochain appel.`) && start(() => mcpRevokeMyToken(tokenId))}>
      Révoquer
    </button>
  );
}
