import { getMcpSettings } from "@/lib/mcp/core";
import { authorizationServerMetadata, json, notFound } from "@/lib/mcp/discovery";

/** Métadonnées du serveur d'autorisation (RFC 8414). */
export async function GET() {
  if (!(await getMcpSettings()).enabled) return notFound();
  return json(authorizationServerMetadata());
}
