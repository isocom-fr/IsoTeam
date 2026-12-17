import { getMcpSettings } from "@/lib/mcp/core";
import { notFound } from "@/lib/mcp/discovery";
import { revokeByToken } from "@/lib/mcp/oauth";

/** Révocation (RFC 7009) : réponse 200 dans tous les cas. */
export async function POST(req: Request) {
  if (!(await getMcpSettings()).enabled) return notFound();
  const raw = (await req.text()).slice(0, 8192);
  let token = "";
  if ((req.headers.get("content-type") ?? "").includes("application/json")) {
    try {
      token = String((JSON.parse(raw) as { token?: unknown }).token ?? "");
    } catch {
      token = "";
    }
  } else token = new URLSearchParams(raw).get("token") ?? "";
  await revokeByToken(token);
  return new Response(null, { status: 200, headers: { "cache-control": "no-store" } });
}
