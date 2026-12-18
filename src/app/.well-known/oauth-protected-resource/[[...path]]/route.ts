import { getMcpSettings } from "@/lib/mcp/core";
import { json, notFound, protectedResourceMetadata } from "@/lib/mcp/discovery";

/** /.well-known/oauth-protected-resource et /.well-known/oauth-protected-resource/api/mcp (RFC 9728). */
export async function GET(_req: Request, ctx: RouteContext<"/.well-known/oauth-protected-resource/[[...path]]">) {
  const { path } = await ctx.params;
  if (path && path.join("/") !== "api/mcp") return notFound();
  if (!(await getMcpSettings()).enabled) return notFound();
  return json(protectedResourceMetadata());
}
