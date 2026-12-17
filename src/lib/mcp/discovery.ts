import "server-only";
import { appUrl } from "@/lib/mail/template";
import { mcpUrl } from "@/lib/mcp/core";
import { OAUTH_SCOPE } from "@/lib/mcp/oauth-rules";

/** Lot E4 : métadonnées OAuth (RFC 9728 et RFC 8414), servies seulement quand l'interrupteur est ouvert. */

export const oauthEndpoints = () => ({
  authorize: `${appUrl()}/oauth/autoriser`,
  token: `${appUrl()}/api/oauth/token`,
  revoke: `${appUrl()}/api/oauth/revoke`,
});

export const protectedResourceMetadata = () => ({
  resource: mcpUrl(),
  authorization_servers: [appUrl()],
  scopes_supported: [OAUTH_SCOPE],
  bearer_methods_supported: ["header"],
  resource_name: "IsoTeams",
});

export const authorizationServerMetadata = () => {
  const e = oauthEndpoints();
  return {
    issuer: appUrl(),
    authorization_endpoint: e.authorize,
    token_endpoint: e.token,
    revocation_endpoint: e.revoke,
    response_types_supported: ["code"],
    grant_types_supported: ["authorization_code", "refresh_token"],
    code_challenge_methods_supported: ["S256"],
    token_endpoint_auth_methods_supported: ["none"],
    revocation_endpoint_auth_methods_supported: ["none"],
    client_id_metadata_document_supported: true,
    authorization_response_iss_parameter_supported: true,
    scopes_supported: [OAUTH_SCOPE],
  };
};

export const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", "cache-control": "no-store", "access-control-allow-origin": "*" } });
export const notFound = () => new Response("Not Found", { status: 404 });
