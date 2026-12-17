import "server-only";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { ZodRawShape } from "zod";
import { z } from "zod";
import { logCall, overRate, type McpContext } from "@/lib/mcp/core";

/** Refus lisible renvoyé tel quel à l'agent (les autres erreurs restent génériques). */
export class ToolRefusal extends Error {}

export type Target = { type: string; id?: string | null } | null;
export type ToolOutput = { text: string; target?: Target };

type Handler<S extends ZodRawShape> = (args: z.infer<z.ZodObject<S>>, ctx: McpContext) => Promise<ToolOutput>;

/** Message d'erreur montrable : refus explicites et erreurs lisibles des fonctions d'IsoTeams, jamais d'erreur technique. */
function publicMessage(e: unknown): string {
  if (e instanceof ToolRefusal) return e.message;
  if (e && typeof e === "object" && "digest" in e && String((e as { digest: unknown }).digest).includes("NOT_FOUND")) return "Introuvable ou inaccessible.";
  if (e instanceof Error && !/prisma|ECONN|timeout|database|SQL/i.test(`${e.name} ${e.message}`) && /[éèàêâûîôç’]/i.test(e.message) && e.message.length < 300) return e.message;
  return "Action impossible.";
}

export function makeServer(ctx: McpContext) {
  const server = new McpServer({ name: "IsoTeams", version: "1.0.0" }, { instructions: "Espace de travail d'équipe d'Isocom. Lecture des conversations, canaux et tâches selon les droits de la personne. L'agent ne publie jamais seul : il propose, la personne valide dans IsoTeams." });

  /** Déclare un outil : limite de 60 appels par minute, journal de chaque appel (sans contenu), erreurs génériques. */
  function tool<S extends ZodRawShape>(name: string, description: string, shape: S, handler: Handler<S>, opts: { readOnly?: boolean } = {}) {
    server.registerTool(
      name,
      { description, inputSchema: shape, annotations: { readOnlyHint: opts.readOnly ?? true, destructiveHint: false, openWorldHint: false } },
      // @ts-expect-error -- le type générique de rappel du SDK ne se déduit pas d'une forme Zod générique ; les arguments sont validés par le SDK.
      async (args: z.infer<z.ZodObject<S>>) => {
        if (await overRate(ctx)) {
          await logCall(ctx, name, null, false);
          return { isError: true, content: [{ type: "text" as const, text: "Trop d’appels : 60 par minute au plus. Réessayez dans une minute." }] };
        }
        try {
          const out = await handler(args, ctx);
          await logCall(ctx, name, out.target ?? null, true);
          return { content: [{ type: "text" as const, text: out.text }] };
        } catch (e) {
          if (!(e instanceof ToolRefusal)) console.error("[mcp]", name, e);
          await logCall(ctx, name, null, false);
          return { isError: true, content: [{ type: "text" as const, text: publicMessage(e) }] };
        }
      },
    );
  }

  return { server, tool };
}

export type ToolFn = ReturnType<typeof makeServer>["tool"];
