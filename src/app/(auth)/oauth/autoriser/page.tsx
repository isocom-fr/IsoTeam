import { Suspense } from "react";
import { notFound, redirect } from "next/navigation";
import { currentAccount } from "@/lib/session";
import { db } from "@/lib/db";
import { appUrl } from "@/lib/mail/template";
import { activeAccess, getMcpSettings, mcpUrl } from "@/lib/mcp/core";
import { clientAllowsRedirect, clientMetadata } from "@/lib/mcp/oauth";
import { AUTHORIZE_FIELDS, checkAuthorize, readAuthorizeParams, redirectWith } from "@/lib/mcp/oauth-rules";
import { AI_WARNING } from "@/lib/mcp/rules";
import { oauthDecide } from "@/lib/mcp-oauth-actions";

export const metadata = { title: "Autoriser Claude · IsoTeams" };

function Problem({ children }: { children: React.ReactNode }) {
  return (
    <div className="space-y-2">
      <h1 className="font-display text-lg font-bold text-navy">Connexion impossible</h1>
      <p className="text-sm text-muted">{children}</p>
    </div>
  );
}

async function Consent({ searchParams }: { searchParams: PageProps<"/oauth/autoriser">["searchParams"] }) {
  const sp = await searchParams;
  const p = readAuthorizeParams((k) => (typeof sp[k] === "string" ? (sp[k] as string) : null));
  if (!(await getMcpSettings()).enabled) notFound();
  const err = checkAuthorize(p, mcpUrl());
  if (err) return <Problem>{err}</Problem>;
  // Connexion d'abord : une visite anonyme ne fait partir aucune requête vers l'extérieur.
  const id = (await currentAccount())?.id;
  if (!id) {
    const self = `/oauth/autoriser?${new URLSearchParams(AUTHORIZE_FIELDS.filter((k) => p[k]).map((k) => [k, p[k]]))}`;
    redirect(`/login?next=${encodeURIComponent(self)}`);
  }
  const client = await clientMetadata(p.client_id);
  if (!client || !clientAllowsRedirect(client, p.redirect_uri)) return <Problem>Application non reconnue : seule l’identité publiée de Claude est acceptée.</Problem>;
  const user = await db.user.findUnique({ where: { id } });
  if (!user?.active) redirect("/login");
  const access = await activeAccess(user.id);
  if (!access)
    return (
      <div className="space-y-3">
        <h1 className="font-display text-lg font-bold text-navy">Accès non autorisé</h1>
        <p className="text-sm">Votre administrateur ne vous a pas ouvert les agents IA. Demandez-lui de vous autoriser dans Administration › Agents IA.</p>
        <a className="btn btn-outline" href={redirectWith(p.redirect_uri, { error: "access_denied", error_description: "Agents IA non autorisés pour ce compte", state: p.state, iss: appUrl() })}>
          Retour à Claude
        </a>
      </div>
    );

  return (
    <form action={oauthDecide} className="space-y-4">
      {AUTHORIZE_FIELDS.map((k) => <input key={k} type="hidden" name={k} value={p[k]} />)}
      <h1 className="font-display text-lg font-bold text-navy">Claude demande l’accès à vos conversations IsoTeams</h1>
      <p className="text-sm text-muted">
        Application : <strong className="text-text">{client.name}</strong> ({client.host}) · retour vers <strong className="text-text">{new URL(p.redirect_uri).host}</strong> · compte : <strong className="text-text">{user.name}</strong>
      </p>
      {new URL(p.redirect_uri).protocol === "http:" && (
        <p className="rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-900">Connexion vers un programme de cet ordinateur (Claude Code). N’autorisez que si vous venez de lancer cette connexion vous-même.</p>
      )}
      <div className="space-y-1 text-sm">
        <p className="font-semibold">Claude pourra, avec vos droits :</p>
        <ul className="list-disc space-y-0.5 pl-5">
          <li>lire les conversations et canaux que vous avez choisis ({access.visibility === "all" ? "toutes" : access.visibility === "selection" ? "votre sélection" : "aucune pour l’instant"}, à régler dans Mon compte › Agents IA) ;</li>
          <li>lire les tableaux de tâches auxquels vous avez accès ;</li>
          {access.canPropose && <li>proposer des messages et des réactions, que vous enverrez ou jetterez vous-même ;</li>}
          {access.canManageTasks && <li>créer et modifier des cartes sur les tableaux où vous êtes éditeur.</li>}
        </ul>
        <p className="text-muted">Claude ne publie jamais rien seul et n’a aucun accès à l’administration. Vous pourrez couper la connexion à tout moment dans Mon compte › Agents IA.</p>
      </div>
      <p className="rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-900">{AI_WARNING}</p>
      <div className="flex justify-end gap-2">
        <button type="submit" name="decision" value="deny" className="btn btn-outline">Refuser</button>
        <button type="submit" name="decision" value="allow" className="btn btn-primary">Autoriser</button>
      </div>
    </form>
  );
}

export default function Page(props: PageProps<"/oauth/autoriser">) {
  return (
    <Suspense fallback={<div className="h-48" />}>
      <Consent searchParams={props.searchParams} />
    </Suspense>
  );
}
