import "server-only";
import type { McpContext } from "@/lib/mcp/core";
import { makeServer } from "@/lib/mcp/server";
import { registerReadTools } from "@/lib/mcp/read-tools";
import { registerProposeTools } from "@/lib/mcp/propose-tools";
import { registerTaskTools } from "@/lib/mcp/task-tools";

/** Outils exposés à l'agent selon les droits accordés par l'administrateur. */
export function registerTools(ctx: McpContext) {
  const { server, tool } = makeServer(ctx);
  tool("whoami", "Qui suis-je : nom de la personne, nom du jeton et droits accordés à l'agent.", {}, async (_a, c) => ({
    text: [
      `Personne : ${c.user.name}${c.user.title ? ` (${c.user.title})` : ""}`,
      `Jeton : ${c.token.name}`,
      `Lecture : conversations ${c.access.visibility === "all" ? "toutes" : c.access.visibility === "selection" ? "sélectionnées" : "aucune"}`,
      `Proposer des messages : ${c.access.canPropose ? "oui" : "non"}`,
      `Créer et modifier des tâches : ${c.access.canManageTasks ? "oui" : "non"}`,
    ].join("\n"),
    target: { type: "user", id: c.user.id },
  }), { title: "Qui suis-je" });
  registerReadTools(tool);
  if (ctx.access.canPropose) registerProposeTools(tool);
  if (ctx.access.canManageTasks) registerTaskTools(tool);
  return server;
}
