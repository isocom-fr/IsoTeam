import "server-only";
import { z } from "zod";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { searchWords } from "@/lib/search-norm";
import { parisMidnight } from "@/lib/status";
import { ACTIVE_CARD, getBoardAccess, myCardsWhere, readableBoardsWhere, requireCard } from "@/lib/tasks";
import { MAX_MESSAGES } from "@/lib/mcp/rules";
import type { ToolFn } from "@/lib/mcp/server";
import { ToolRefusal } from "@/lib/mcp/server";
import { joinBlocks, messageBlock, paris, parisDate } from "@/lib/mcp/format";
import {
  readableChannelMessageWhere,
  readableChannelWhere,
  readableChatMessageWhere,
  readableConversationWhere,
  refused,
  requireReadableChannel,
  requireReadableConversation,
} from "@/lib/mcp/scope";

/** Lot E2 : outils de lecture, avec exactement les droits de la personne. */

const id = z.string().min(1).max(64);
const limit = (def: number) => z.number().int().min(1).max(MAX_MESSAGES).default(def);
const userSel = { select: { name: true } } as const;
const chatInclude = { author: userSel, reactions: { include: { user: userSel } }, files: { select: { id: true, name: true, size: true } } } satisfies Prisma.ChatMessageInclude;
const postInclude = { ...chatInclude, _count: { select: { replies: { where: { deletedAt: null } } } } } satisfies Prisma.MessageInclude;

const convLabel = (c: { title: string | null; members: { user: { id: string; name: string } }[] }, me: string) =>
  c.title || c.members.filter((m) => m.user.id !== me).map((m) => m.user.name).join(", ") || "Conversation avec moi-même";

/** Curseur de pagination : identifiant du plus ancien message déjà lu (on remonte dans le temps). */
async function cursorDate(kind: "chat" | "post", before?: string) {
  if (!before) return null;
  const row = kind === "chat" ? await db.chatMessage.findUnique({ where: { id: before }, select: { createdAt: true, id: true } }) : await db.message.findUnique({ where: { id: before }, select: { createdAt: true, id: true } });
  if (!row) throw new ToolRefusal("Curseur inconnu : relancez sans « before ».");
  return row;
}
const olderThan = (c: { createdAt: Date; id: string } | null) => (c ? { OR: [{ createdAt: { lt: c.createdAt } }, { createdAt: c.createdAt, id: { lt: c.id } }] } : {});

export function registerReadTools(tool: ToolFn) {
  tool("list_conversations", "Liste mes conversations (individuelles et de groupe) visibles par l'agent, la plus récente d'abord, avec leur identifiant.", { limit: z.number().int().min(1).max(100).default(30) }, async ({ limit: n }, ctx) => {
    const rows = await db.conversation.findMany({
      where: readableConversationWhere(ctx),
      orderBy: { lastMessageAt: "desc" },
      take: n,
      include: { members: { include: { user: { select: { id: true, name: true } } } } },
    });
    if (!rows.length) return { text: "Aucune conversation visible par l'agent (voir Mon compte › Agents IA dans IsoTeams)." };
    const me = (r: (typeof rows)[number]) => r.members.find((m) => m.userId === ctx.user.id);
    return {
      text: rows
        .map((r) => `[${r.id}] ${convLabel(r, ctx.user.id)}${r.isGroup ? " (groupe)" : ""} · dernier message ${paris(r.lastMessageAt)}${(me(r)?.lastReadAt ?? r.lastMessageAt) < r.lastMessageAt ? " · non lu" : ""}`)
        .join("\n"),
    };
  });

  tool("list_channels", "Liste les canaux d'équipe visibles par l'agent (équipe › canal), avec leur identifiant.", { team: z.string().max(100).optional().describe("Filtrer sur le nom d'une équipe") }, async ({ team }, ctx) => {
    const rows = await db.channel.findMany({
      where: { AND: [readableChannelWhere(ctx), team ? { team: { name: { contains: team, mode: "insensitive" } } } : {}] },
      orderBy: [{ team: { name: "asc" } }, { isDefault: "desc" }, { name: "asc" }],
      take: 500,
      include: { team: { select: { name: true } } },
    });
    if (!rows.length) return { text: "Aucun canal visible par l'agent." };
    return { text: rows.map((c) => `[${c.id}] ${c.team.name} › ${c.name}${c.visibility === "private" ? " (privé)" : ""}${c.description ? ` · ${c.description.slice(0, 120)}` : ""}`).join("\n") };
  });

  tool(
    "read_messages",
    "Lit les messages d'une conversation ou les publications d'un canal (du plus ancien au plus récent dans la page). Pagination : passer « before » = identifiant le plus ancien reçu pour remonter.",
    { conversation_id: id.optional(), channel_id: id.optional(), limit: limit(50), before: id.optional() },
    async ({ conversation_id, channel_id, limit: n, before }, ctx) => {
      if (!!conversation_id === !!channel_id) throw new ToolRefusal("Indiquez soit conversation_id, soit channel_id.");
      if (conversation_id) {
        const { conversation } = await requireReadableConversation(ctx, conversation_id);
        const cur = await cursorDate("chat", before);
        const rows = await db.chatMessage.findMany({
          where: { AND: [await readableChatMessageWhere(ctx, conversation_id), olderThan(cur)] },
          orderBy: [{ createdAt: "desc" }, { id: "desc" }],
          take: n,
          include: chatInclude,
        });
        const page = rows.reverse();
        const more = rows.length === n ? `\n\nSuite plus ancienne : before = "${page[0].id}"` : "";
        return { text: `Conversation : ${convLabel(conversation, ctx.user.id)}\n\n${page.length ? joinBlocks(page.map((m) => messageBlock(m))) : "Aucun message."}${more}`, target: { type: "conversation", id: conversation_id } };
      }
      const channel = await requireReadableChannel(ctx, channel_id!);
      const cur = await cursorDate("post", before);
      const rows = await db.message.findMany({
        where: { channelId: channel.id, parentId: null, deletedAt: null, ...olderThan(cur) },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        take: n,
        include: postInclude,
      });
      const page = rows.reverse();
      const more = rows.length === n ? `\n\nSuite plus ancienne : before = "${page[0].id}"` : "";
      return {
        text: `Canal : ${channel.team.name} › ${channel.name}\n\n${page.length ? joinBlocks(page.map((m) => messageBlock({ ...m, replies: m._count.replies }))) : "Aucune publication."}${more}`,
        target: { type: "channel", id: channel.id },
      };
    },
  );

  tool("recent_messages", "Derniers messages reçus ou écrits dans toutes mes conversations et canaux visibles, le plus récent d'abord.", { hours: z.number().int().min(1).max(168).default(24), limit: limit(50) }, async ({ hours, limit: n }, ctx) => {
    const since = new Date(Date.now() - hours * 3600_000);
    const [chats, posts] = await Promise.all([
      db.chatMessage.findMany({
        where: { AND: [await readableChatMessageWhere(ctx), { createdAt: { gte: since } }] },
        orderBy: { createdAt: "desc" },
        take: n,
        include: { ...chatInclude, conversation: { include: { members: { include: { user: { select: { id: true, name: true } } } } } } },
      }),
      db.message.findMany({
        where: { ...readableChannelMessageWhere(ctx), createdAt: { gte: since } },
        orderBy: { createdAt: "desc" },
        take: n,
        include: { ...postInclude, channel: { select: { name: true, team: { select: { name: true } } } } },
      }),
    ]);
    const all = [
      ...chats.map((m) => ({ at: m.createdAt, block: messageBlock({ ...m, where: `conversation ${convLabel(m.conversation, ctx.user.id)} [${m.conversationId}]` }) })),
      ...posts.map((m) => ({ at: m.createdAt, block: messageBlock({ ...m, replies: m.parentId ? 0 : m._count.replies, where: `${m.channel.team.name} › ${m.channel.name} [${m.channelId}]${m.parentId ? ` · réponse au fil ${m.parentId}` : ""}` }) })),
    ]
      .sort((a, b) => b.at.getTime() - a.at.getTime())
      .slice(0, n);
    return { text: all.length ? joinBlocks(all.map((x) => x.block)) : `Aucun message depuis ${hours} h.` };
  });

  tool(
    "search_messages",
    "Recherche dans les messages visibles (sans accents ni majuscules, tous les mots doivent être présents). Option : limiter à une conversation ou un canal.",
    { query: z.string().min(2).max(100), conversation_id: id.optional(), channel_id: id.optional(), limit: limit(30) },
    async ({ query, conversation_id, channel_id, limit: n }, ctx) => {
      const words = searchWords(query);
      if (!words.length) throw new ToolRefusal("Recherche vide.");
      const text = words.map((w) => ({ OR: [{ searchText: { contains: w } }, { files: { some: { searchText: { contains: w } } } }] }));
      if (conversation_id) await requireReadableConversation(ctx, conversation_id);
      if (channel_id) await requireReadableChannel(ctx, channel_id);
      const [chats, posts] = await Promise.all([
        channel_id
          ? []
          : db.chatMessage.findMany({
              where: { AND: [await readableChatMessageWhere(ctx, conversation_id), ...text] },
              orderBy: { createdAt: "desc" },
              take: n,
              include: { ...chatInclude, conversation: { include: { members: { include: { user: { select: { id: true, name: true } } } } } } },
            }),
        conversation_id
          ? []
          : db.message.findMany({
              where: { AND: [readableChannelMessageWhere(ctx), channel_id ? { channelId: channel_id } : {}, ...text] },
              orderBy: { createdAt: "desc" },
              take: n,
              include: { ...postInclude, channel: { select: { name: true, team: { select: { name: true } } } } },
            }),
      ]);
      const all = [
        ...chats.map((m) => ({ at: m.createdAt, block: messageBlock({ ...m, where: `conversation ${convLabel(m.conversation, ctx.user.id)} [${m.conversationId}]` }) })),
        ...posts.map((m) => ({ at: m.createdAt, block: messageBlock({ ...m, replies: m.parentId ? 0 : m._count.replies, where: `${m.channel.team.name} › ${m.channel.name} [${m.channelId}]${m.parentId ? ` · réponse au fil ${m.parentId}` : ""}` }) })),
      ]
        .sort((a, b) => b.at.getTime() - a.at.getTime())
        .slice(0, n);
      return {
        text: all.length ? `${all.length} résultat${all.length > 1 ? "s" : ""}\n\n${joinBlocks(all.map((x) => x.block))}` : "Aucun résultat.",
        target: conversation_id ? { type: "conversation", id: conversation_id } : channel_id ? { type: "channel", id: channel_id } : null,
      };
    },
  );

  tool("get_thread", "Lit un fil de canal : la publication et ses réponses (200 au plus).", { message_id: id }, async ({ message_id }, ctx) => {
    const msg = await db.message.findUnique({ where: { id: message_id }, select: { id: true, parentId: true, channelId: true } });
    if (!msg) throw refused();
    const channel = await requireReadableChannel(ctx, msg.channelId);
    const rootId = msg.parentId ?? msg.id;
    const root = await db.message.findFirst({ where: { id: rootId, deletedAt: null }, include: chatInclude });
    if (!root) throw refused();
    const replies = await db.message.findMany({ where: { parentId: rootId, deletedAt: null }, orderBy: { createdAt: "asc" }, take: MAX_MESSAGES, include: chatInclude });
    return {
      text: `Fil dans ${channel.team.name} › ${channel.name}\n\n${joinBlocks([messageBlock(root), ...replies.map((r) => messageBlock(r))])}`,
      target: { type: "channel", id: channel.id },
    };
  });

  tool("list_boards", "Liste les tableaux de tâches auxquels j'ai accès, avec mon droit (lecture ou modification).", {}, async (_a, ctx) => {
    const boards = await db.taskBoard.findMany({
      where: readableBoardsWhere(ctx.user.id),
      orderBy: [{ project: { name: "asc" } }, { position: "asc" }],
      take: 300,
      include: { project: { select: { name: true, ownerId: true, managers: { where: { userId: ctx.user.id }, select: { userId: true } } } }, members: { where: { userId: ctx.user.id }, select: { role: true } } },
    });
    if (!boards.length) return { text: "Aucun tableau." };
    return {
      text: boards
        .map((b) => {
          const edit = b.project.ownerId === ctx.user.id || b.project.managers.length > 0 || b.members[0]?.role === "EDITOR";
          return `[${b.id}] ${b.project.ownerId ? "Mes tâches" : b.project.name} › ${b.name} · ${edit ? "modification" : "lecture"}`;
        })
        .join("\n"),
    };
  });

  tool("read_board", "Lit un tableau : ses listes et ses cartes actives (200 au plus).", { board_id: id }, async ({ board_id }, ctx) => {
    const access = await getBoardAccess(board_id, ctx.user).catch(() => null);
    if (!access) throw refused();
    const lists = await db.taskList.findMany({
      where: { boardId: board_id },
      orderBy: { position: "asc" },
      include: { cards: { where: ACTIVE_CARD, orderBy: { position: "asc" }, take: MAX_MESSAGES, include: { members: { include: { user: userSel } }, labels: { include: { label: { select: { name: true } } } } } } },
    });
    let n = 0;
    const text = lists
      .map((l) => {
        const cards = l.cards.filter(() => n++ < MAX_MESSAGES);
        return [`## ${l.name} [${l.id}]`, ...cards.map((c) => `- [${c.id}] ${c.name}${c.dueDate ? ` · échéance ${parisDate(c.dueDate)}${c.dueCompleted ? " (terminée)" : ""}` : ""}${c.members.length ? ` · ${c.members.map((m) => m.user.name).join(", ")}` : ""}${c.labels.length ? ` · ${c.labels.map((x) => x.label.name).filter(Boolean).join(", ")}` : ""}`)].join("\n");
      })
      .join("\n\n");
    return { text: `Tableau : ${access.project.ownerId ? "Mes tâches" : access.project.name} › ${access.board.name} (${access.canEdit ? "modification" : "lecture"})\n\n${text || "Aucune liste."}`, target: { type: "board", id: board_id } };
  });

  tool("get_card", "Détail d'une carte : description, échéance, membres, checklists, commentaires récents, origine.", { card_id: id }, async ({ card_id }, ctx) => {
    const { card } = await requireCard(card_id, ctx.user, false).catch(() => {
      throw refused();
    });
    if (card.trashedAt) throw refused();
    const full = await db.taskCard.findUniqueOrThrow({
      where: { id: card.id },
      include: {
        list: { select: { name: true } },
        board: { select: { name: true } },
        members: { include: { user: userSel } },
        labels: { include: { label: { select: { name: true } } } },
        checklists: { orderBy: { position: "asc" }, include: { items: { orderBy: { position: "asc" }, include: { assignee: userSel } } } },
        comments: { orderBy: { createdAt: "desc" }, take: 30, include: { user: userSel } },
        attachments: { select: { id: true, name: true, url: true } },
      },
    });
    const lines = [
      `[${full.id}] ${full.name}`,
      `Tableau ${full.board.name} › liste ${full.list.name}${full.archivedAt ? " (archivée)" : ""}`,
      full.dueDate ? `Échéance : ${paris(full.dueDate)}${full.dueCompleted ? " (terminée)" : ""}` : "Sans échéance",
      full.members.length ? `Membres : ${full.members.map((m) => m.user.name).join(", ")}` : "",
      full.labels.length ? `Étiquettes : ${full.labels.map((l) => l.label.name).filter(Boolean).join(", ")}` : "",
      full.sourceLabel ? `Origine : ${full.sourceLabel}` : "",
      full.description ? `\nDescription :\n${full.description}` : "",
      ...full.checklists.map((cl) => `\nChecklist « ${cl.name} » [${cl.id}] :\n${cl.items.map((i) => `- [${i.done ? "x" : " "}] ${i.name} [${i.id}]${i.assignee ? ` · ${i.assignee.name}` : ""}`).join("\n") || "(vide)"}`),
      full.attachments.length ? `\nPièces jointes (non transmises) : ${full.attachments.map((a) => a.name).join(", ")}` : "",
      full.comments.length ? `\nCommentaires récents :\n${full.comments.reverse().map((c) => `${paris(c.createdAt)} · ${c.user?.name ?? "Compte supprimé"} : ${c.text}`).join("\n")}` : "",
    ];
    return { text: lines.filter(Boolean).join("\n"), target: { type: "card", id: full.id } };
  });

  tool(
    "my_tasks",
    "Mes cartes (dont je suis membre). Filtre : en_retard, cette_semaine, sans_echeance ou toutes.",
    { filter: z.enum(["toutes", "en_retard", "cette_semaine", "sans_echeance"]).default("toutes") },
    async ({ filter }, ctx) => {
      const now = new Date();
      const weekEnd = parisMidnight(now, 7);
      const due: Prisma.TaskCardWhereInput =
        filter === "en_retard" ? { dueDate: { lt: now }, dueCompleted: false } : filter === "cette_semaine" ? { dueDate: { gte: parisMidnight(now, 0), lt: weekEnd } } : filter === "sans_echeance" ? { dueDate: null } : {};
      const cards = await db.taskCard.findMany({
        where: { AND: [myCardsWhere(ctx.user.id), due] },
        orderBy: [{ dueDate: { sort: "asc", nulls: "last" } }, { updatedAt: "desc" }],
        take: MAX_MESSAGES,
        include: { list: { select: { name: true } }, board: { select: { name: true } } },
      });
      if (!cards.length) return { text: "Aucune carte." };
      return { text: cards.map((c) => `- [${c.id}] ${c.name} · ${c.board.name} › ${c.list.name}${c.dueDate ? ` · échéance ${parisDate(c.dueDate)}${c.dueCompleted ? " (terminée)" : c.dueDate < now ? " (en retard)" : ""}` : ""}`).join("\n") };
    },
  );
}
