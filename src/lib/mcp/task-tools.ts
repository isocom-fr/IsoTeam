import "server-only";
import { z } from "zod";
import { db } from "@/lib/db";
import type { ToolFn } from "@/lib/mcp/server";
import { ToolRefusal } from "@/lib/mcp/server";
import { MAX_PENDING } from "@/lib/mcp/proposals";
import { addChecklistItemAsAgent, assignableIds, createCardAsAgent, editableCard, toggleChecklistItemAsAgent, updateCardAsAgent } from "@/lib/mcp/task-ops";

/**
 * Lot E3 bis : tâches. En direct sur les tableaux où la personne est éditrice : créer une carte, la modifier,
 * gérer sa checklist. Par proposition validée : affecter des collègues, commenter. Rien d'autre.
 */

const id = z.string().min(1).max(64);
const iso = z.string().max(40).nullable().optional().describe("Date ISO 8601, ou null pour retirer");

export function registerTaskTools(tool: ToolFn) {
  tool(
    "create_card",
    "Crée une carte en haut d'une liste (tableau où la personne est éditrice). La personne est ajoutée comme membre. source_url / source_label : lien vers l'origine (message, document).",
    { list_id: id, name: z.string().min(1).max(500), description: z.string().max(20000).optional(), due: iso, source_url: z.string().max(500).optional(), source_label: z.string().max(200).optional() },
    async (a, ctx) => {
      const card = await createCardAsAgent(ctx, { listId: a.list_id, name: a.name, description: a.description, due: a.due ?? undefined, sourceUrl: a.source_url, sourceLabel: a.source_label });
      return { text: `Carte créée : [${card.id}] ${card.name}`, target: { type: "card", id: card.id } };
    },
    { title: "Créer une carte", readOnly: false, destructive: true },
  );

  tool(
    "update_card",
    "Modifie une carte : titre, description, échéance (ISO ou null), échéance terminée (done), ou liste du même tableau (list_id). Ni suppression, ni archivage.",
    { card_id: id, name: z.string().max(500).optional(), description: z.string().max(20000).optional(), due: iso, done: z.boolean().optional(), list_id: id.optional() },
    async (a, ctx) => {
      const changes = await updateCardAsAgent(ctx, a.card_id, { name: a.name, description: a.description, due: a.due, done: a.done, listId: a.list_id });
      return { text: changes.length ? `Carte modifiée : ${changes.join(", ")}.` : "Aucun changement.", target: { type: "card", id: a.card_id } };
    },
    { title: "Modifier une carte", readOnly: false, destructive: true },
  );

  tool(
    "add_checklist_item",
    "Ajoute un élément à une checklist de la carte (la première, ou checklist_id ; une checklist est créée s'il n'y en a pas).",
    { card_id: id, text: z.string().min(1).max(1000), checklist_id: id.optional() },
    async (a, ctx) => {
      const item = await addChecklistItemAsAgent(ctx, a.card_id, a.text, a.checklist_id);
      return { text: `Élément ajouté : [${item.id}] ${item.name}`, target: { type: "card", id: a.card_id } };
    },
    { title: "Ajouter à une checklist", readOnly: false, destructive: true },
  );

  tool(
    "toggle_checklist_item",
    "Coche ou décoche un élément de checklist.",
    { item_id: id, done: z.boolean() },
    async (a, ctx) => {
      const { card, item } = await toggleChecklistItemAsAgent(ctx, a.item_id, a.done);
      return { text: `« ${item.name} » ${a.done ? "coché" : "décoché"}.`, target: { type: "card", id: card.id } };
    },
    { title: "Cocher un élément", readOnly: false, destructive: true },
  );

  const room = async (userId: string) => {
    const n = await db.mcpProposal.count({ where: { userId, status: "pending", createdAt: { gt: new Date(Date.now() - 86400_000) } } });
    if (n >= MAX_PENDING) throw new ToolRefusal(`${MAX_PENDING} propositions en attente au plus.`);
  };

  tool(
    "propose_card_members",
    "Propose d'affecter des collègues à une carte (identifiants de personnes ayant accès au tableau). La personne valide dans IsoTeams.",
    { card_id: id, user_ids: z.array(id).min(1).max(20) },
    async (a, ctx) => {
      const { card } = await editableCard(ctx, a.card_id);
      await room(ctx.user.id);
      const allowed = await assignableIds(card.id);
      const ids = [...new Set(a.user_ids)];
      const bad = ids.filter((u) => !allowed.has(u));
      if (bad.length) throw new ToolRefusal("Certaines personnes n’ont pas accès à ce tableau.");
      const users = await db.user.findMany({ where: { id: { in: ids }, active: true }, select: { id: true, name: true } });
      if (users.length !== ids.length) throw new ToolRefusal("Certaines personnes sont inconnues ou désactivées.");
      const p = await db.mcpProposal.create({
        data: { userId: ctx.user.id, tokenId: ctx.token.id, tokenName: ctx.token.name, kind: "card_members", cardId: card.id, content: users.map((u) => u.name).join(", "), data: { userIds: ids } },
      });
      return { text: `Proposition ${p.id} créée : la personne la validera sur la carte ou dans Activité.`, target: { type: "card", id: card.id } };
    },
    { title: "Proposer des membres pour une carte", readOnly: false },
  );

  tool(
    "propose_comment",
    "Propose un commentaire sur une carte. La personne le valide, le modifie ou le jette dans IsoTeams.",
    { card_id: id, text: z.string().min(1).max(10000) },
    async (a, ctx) => {
      const { card } = await editableCard(ctx, a.card_id);
      await room(ctx.user.id);
      const p = await db.mcpProposal.create({ data: { userId: ctx.user.id, tokenId: ctx.token.id, tokenName: ctx.token.name, kind: "comment", cardId: card.id, content: a.text.trim() } });
      return { text: `Proposition ${p.id} créée : la personne la validera sur la carte ou dans Activité.`, target: { type: "card", id: card.id } };
    },
    { title: "Proposer un commentaire", readOnly: false },
  );
}
