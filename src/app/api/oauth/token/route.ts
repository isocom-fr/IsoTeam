import { getMcpSettings } from "@/lib/mcp/core";
import { json, notFound } from "@/lib/mcp/discovery";
import { OAuthError, exchangeCode, refreshTokens } from "@/lib/mcp/oauth";

/** Point de jeton OAuth 2.1 (client public, PKCE). Accepte application/x-www-form-urlencoded (et JSON). */
async function readBody(req: Request): Promise<Record<string, string>> {
  const type = req.headers.get("content-type") ?? "";
  const raw = (await req.text()).slice(0, 8192);
  if (type.includes("application/json")) {
    try {
      const o = JSON.parse(raw) as Record<string, unknown>;
      return Object.fromEntries(Object.entries(o).map(([k, v]) => [k, typeof v === "string" ? v : ""]));
    } catch {
      return {};
    }
  }
  return Object.fromEntries(new URLSearchParams(raw));
}

export async function POST(req: Request) {
  if (!(await getMcpSettings()).enabled) return notFound();
  const b = await readBody(req);
  try {
    if (b.grant_type === "authorization_code")
      return json(await exchangeCode({ code: b.code ?? "", redirectUri: b.redirect_uri ?? "", clientId: b.client_id ?? "", verifier: b.code_verifier ?? "" }));
    if (b.grant_type === "refresh_token") return json(await refreshTokens({ refreshToken: b.refresh_token ?? "", clientId: b.client_id ?? "" }));
    return json({ error: "unsupported_grant_type" }, 400);
  } catch (e) {
    if (e instanceof OAuthError) return json({ error: e.code, error_description: e.message }, e.code === "invalid_client" ? 401 : 400);
    console.error("[oauth] jeton", e);
    return json({ error: "server_error" }, 500);
  }
}
