"use server";

import { redirect } from "next/navigation";
import { requireUser } from "@/lib/session";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { appUrl } from "@/lib/mail/template";
import { activeAccess, getMcpSettings, mcpUrl } from "@/lib/mcp/core";
import { clientAllowsRedirect, clientMetadata, createCode } from "@/lib/mcp/oauth";
import { checkAuthorize, readAuthorizeParams, redirectWith } from "@/lib/mcp/oauth-rules";
import { UserError } from "@/lib/user-error";

/**
 * Lot E4 : décision de l'écran de consentement. Tout est revérifié côté serveur (paramètres, client, adresse
 * de retour, interrupteur, autorisation de l'administrateur) : les champs cachés du formulaire ne sont jamais crus.
 */
export async function oauthDecide(fd: FormData) {
  const user = await requireUser();
  const p = readAuthorizeParams((k) => {
    const v = fd.get(k);
    return typeof v === "string" ? v : null;
  });
  const settings = await getMcpSettings();
  if (!settings.enabled || checkAuthorize(p, mcpUrl())) throw new UserError("Demande d’autorisation invalide.");
  const client = await clientMetadata(p.client_id);
  if (!client || !clientAllowsRedirect(client, p.redirect_uri)) throw new UserError("Application non reconnue.");
  const back = (params: Record<string, string>) => redirect(redirectWith(p.redirect_uri, { ...params, state: p.state, iss: appUrl() }));
  const access = await activeAccess(user.id);
  if (!access) back({ error: "access_denied", error_description: "Agents IA non autorisés pour ce compte" });
  if (fd.get("decision") !== "allow") back({ error: "access_denied", error_description: "Refusé par la personne" });
  // Consentir vaut acceptation de l'avertissement (affiché sur l'écran).
  if (!access!.warningAcceptedAt) await db.mcpAccess.update({ where: { userId: user.id }, data: { warningAcceptedAt: new Date() } });
  const code = await createCode({ userId: user.id, clientId: client.clientId, clientName: client.name, redirectUri: p.redirect_uri, codeChallenge: p.code_challenge });
  await audit({ actorId: user.id, action: "mcp.connect", targetType: "user", targetId: user.id, targetName: user.name, after: { application: `${client.name} (${client.host})` } });
  back({ code });
}
