import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { authenticate, getMcpSettings, resourceMetadataUrl } from "@/lib/mcp/core";
import { registerTools } from "@/lib/mcp/tools";

/**
 * Lot E : serveur MCP d'IsoTeams (Streamable HTTP, sans session). Fermé par défaut :
 * 404 tant que l'interrupteur est coupé, 401 sans détail si le jeton est absent ou refusé.
 */

const notFound = () => new Response("Not Found", { status: 404 });
const unauthorized = () =>
  new Response(null, { status: 401, headers: { "WWW-Authenticate": `Bearer resource_metadata="${resourceMetadataUrl()}"`, "Cache-Control": "no-store" } });

async function handle(req: Request) {
  const settings = await getMcpSettings();
  if (!settings.enabled) return notFound();
  const ctx = await authenticate(req.headers.get("authorization"), settings);
  if (!ctx) return unauthorized();
  const server = registerTools(ctx);
  const transport = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
  await server.connect(transport);
  try {
    return await transport.handleRequest(req);
  } finally {
    await server.close().catch(() => undefined);
  }
}

export const POST = handle;

/** Sans session : pas de flux GET ni de fermeture de session (405), après les mêmes contrôles d'accès. */
async function noStream(req: Request) {
  const settings = await getMcpSettings();
  if (!settings.enabled) return notFound();
  if (!(await authenticate(req.headers.get("authorization"), settings))) return unauthorized();
  return new Response("Method Not Allowed", { status: 405, headers: { Allow: "POST" } });
}

export const GET = noStream;
export const DELETE = noStream;
