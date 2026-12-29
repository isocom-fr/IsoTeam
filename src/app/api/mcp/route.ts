import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { authenticate, getMcpSettings, resourceMetadataUrl, startCall } from "@/lib/mcp/core";
import { registerTools } from "@/lib/mcp/tools";

/**
 * Lot E : serveur MCP d'IsoTeams (Streamable HTTP, sans session). Fermé par défaut :
 * 404 tant que l'interrupteur est coupé, 401 sans détail si le jeton est absent ou refusé.
 */

const notFound = () => new Response("Not Found", { status: 404 });
const unauthorized = () =>
  new Response(null, { status: 401, headers: { "WWW-Authenticate": `Bearer resource_metadata="${resourceMetadataUrl()}"`, "Cache-Control": "no-store" } });

const badRequest = (message: string, status = 400) => Response.json({ jsonrpc: "2.0", error: { code: -32600, message }, id: null }, { status });
const MAX_BODY = 1_000_000;

async function handle(req: Request) {
  const settings = await getMcpSettings();
  if (!settings.enabled) return notFound();
  const ctx = await authenticate(req.headers.get("authorization"), settings);
  if (!ctx) return unauthorized();
  if (Number(req.headers.get("content-length") ?? "0") > MAX_BODY) return badRequest("Requête trop lourde.", 413);
  const raw = await req.text();
  if (raw.length > MAX_BODY) return badRequest("Requête trop lourde.", 413);
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return badRequest("JSON illisible.");
  }
  // Lots d'appels : retirés du protocole depuis juin 2025, ils contournaient la limite de 60 par minute.
  if (Array.isArray(body)) return badRequest("Un seul appel par requête.");
  const call = body as { method?: unknown; params?: { name?: unknown } } | null;
  const server = registerTools(ctx);
  const transport = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
  await server.connect(transport);
  try {
    const res = await transport.handleRequest(new Request(req.url, { method: "POST", headers: req.headers }), { parsedBody: body });
    // Outil inconnu ou paramètres invalides : refusés avant l'outil, tracés quand même.
    if (call?.method === "tools/call" && !ctx.called) await startCall(ctx, typeof call.params?.name === "string" ? call.params.name : "inconnu", null).catch(() => undefined);
    return res;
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
