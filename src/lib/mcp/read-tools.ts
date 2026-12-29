import "server-only";
import { z } from "zod";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { searchWords } from "@/lib/search-norm";
import { parisMidnight } from "@/lib/status";
import { ACTIVE_CARD, getBoardAccess, myCardsWhere, readableBoardsWhere, requireCard } from "@/lib/tasks";
import { MAX_MESSAGES, MAX_REPLY } from "@/lib/mcp/rules";
import type { ToolFn } from "@/lib/mcp/server";
import { ToolRefusal } from "@/lib/mcp/server";
import { assignableIds } from "@/lib/mcp/task-ops";
import { fit, joinBlocks, messageBlock, oneLine, paris, parisDate, quoted } from "@/lib/mcp/format";
import {
  hiddenCopies,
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
  oneLine(c.title || c.members.filter((m) => m.user.id !== me).map((m) => m.user.name).join(", ")) || "Conversation avec moi-même";

/** Page de messages (ordre chronologique) : si elle est trop longue, les plus anciens sont reportés à la page suivante. */
function pageText(blocks: string[], ids: string[], full: boolean, empty: string) {
  if (!blocks.length) return empty;
  const { blocks: kept, cut } = fit(blocks, "end");
  return `${joinBlocks(kept)}${full || cut ? `\n\nSuite plus ancienne : before = "${ids[cut]}"` : ""}`;
}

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
  }, { title: "Lister mes conversations" });

  tool("list_channels", "Liste les canaux d'équipe visibles par l'agent (équipe › canal), avec leur identifiant.", { team: z.string().max(100).optional().describe("Filtrer sur le nom d'une équipe") }, async ({ team }, ctx) => {
    const rows = await db.channel.findMany({
      where: { AND: [readableChannelWhere(ctx), team ? { team: { name: { contains: team, mode: "insensitive" } } } : {}] },
      orderBy: [{ team: { name: "asc" } }, { isDefault: "desc" }, { name: "asc" }],
      take: 500,
      include: { team: { select: { name: true } } },
    });
    if (!rows.length) return { text: "Aucun canal visible par l'agent." };
    return { text: rows.map((c) => `[${c.id}] ${c.team.name} › ${c.name}${c.visibility === "private" ? " (privé)" : ""}${c.description ? ` · ${oneLine(c.description).slice(0, 120)}` : ""}`).join("\n") };
  }, { title: "Lister les canaux" });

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
        const hidden = await hiddenCopies(ctx, page);
        return { text: `Conversation : ${convLabel(conversation, ctx.user.id)}\n\n${pageText(page.map((m) => messageBlock({ ...m, hidden: hidden(m) })), page.map((m) => m.id), rows.length === n, "Aucun message.")}`, target: { type: "conversation", id: conversation_id } };
      }
      const channel = await requireReadableChannel(ctx, channel_id!);
      const cur = await cursorDate("post", before);
      const rows = await db.message.findMany({
        where: { channelId: channel.id, parentId: null, deletedAt: null, kind: { not: "deleted" }, ...olderThan(cur) },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        take: n,
        include: postInclude,
      });
      const page = rows.reverse();
      const hidden = await hiddenCopies(ctx, page);
      return {
        text: `Canal : ${channel.team.name} › ${channel.name}\n\n${pageText(page.map((m) => messageBlock({ ...m, replies: m._count.replies, hidden: hidden(m) })), page.map((m) => m.id), rows.length === n, "Aucune publication.")}`,
        target: { type: "channel", id: channel.id },
      };
    },
    { title: "Lire des messages" },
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
    const hidden = await hiddenCopies<{ sourceChannelId: string | null }>(ctx, [...chats, ...posts]);
    const all = [
      ...chats.map((m) => ({ at: m.createdAt, block: messageBlock({ ...m, hidden: hidden(m), where: `conversation ${convLabel(m.conversation, ctx.user.id)} [${m.conversationId}]` }) })),
      ...posts.map((m) => ({ at: m.createdAt, block: messageBlock({ ...m, hidden: hidden(m), replies: m.parentId ? 0 : m._count.replies, where: `${m.channel.team.name} › ${m.channel.name} [${m.channelId}]${m.parentId ? ` · réponse au fil ${m.parentId}` : ""}` }) })),
    ]
      .sort((a, b) => b.at.getTime() - a.at.getTime())
      .slice(0, n);
    const { blocks, cut } = fit(all.map((x) => x.block), "start");
    return { text: all.length ? `${joinBlocks(blocks)}${cut ? `\n\n(${cut} messages plus anciens non montrés : réduisez « hours » ou « limit ».)` : ""}` : `Aucun message depuis ${hours} h.`, target: { type: "all" } };
  }, { title: "Derniers messages" });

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
      // Résultat trouvé dans une copie hors de portée : écarté, sinon la recherche révélerait qu'un mot s'y trouve.
      const hidden = await hiddenCopies<{ sourceChannelId: string | null }>(ctx, [...chats, ...posts]);
      const all = [
        ...chats.filter((m) => !hidden(m)).map((m) => ({ at: m.createdAt, block: messageBlock({ ...m, where: `conversation ${convLabel(m.conversation, ctx.user.id)} [${m.conversationId}]` }) })),
        ...posts.filter((m) => !hidden(m)).map((m) => ({ at: m.createdAt, block: messageBlock({ ...m, replies: m.parentId ? 0 : m._count.replies, where: `${m.channel.team.name} › ${m.channel.name} [${m.channelId}]${m.parentId ? ` · réponse au fil ${m.parentId}` : ""}` }) })),
      ]
        .sort((a, b) => b.at.getTime() - a.at.getTime())
        .slice(0, n);
      const { blocks, cut } = fit(all.map((x) => x.block), "start");
      return {
        text: all.length ? `${all.length} résultat${all.length > 1 ? "s" : ""}${cut ? ` (${blocks.length} montrés : réduisez « limit » ou précisez la recherche)` : ""}\n\n${joinBlocks(blocks)}` : "Aucun résultat.",
        target: conversation_id ? { type: "conversation", id: conversation_id } : channel_id ? { type: "channel", id: channel_id } : { type: "all" },
      };
    },
    { title: "Rechercher dans les messages" },
  );

  tool("get_thread", "Lit un fil de canal : la publication et ses réponses (200 au plus).", { message_id: id }, async ({ message_id }, ctx) => {
    const msg = await db.message.findUnique({ where: { id: message_id }, select: { id: true, parentId: true, channelId: true } });
    if (!msg) throw refused();
    const channel = await requireReadableChannel(ctx, msg.channelId);
    const rootId = msg.parentId ?? msg.id;
    const root = await db.message.findFirst({ where: { id: rootId, deletedAt: null }, include: chatInclude });
    if (!root) throw refused();
    const replies = await db.message.findMany({ where: { parentId: rootId, deletedAt: null }, orderBy: { createdAt: "asc" }, take: MAX_MESSAGES, include: chatInclude });
    const hidden = await hiddenCopies(ctx, [root, ...replies]);
    const { blocks, cut } = fit(replies.map((r) => messageBlock({ ...r, hidden: hidden(r) })), "end", MAX_REPLY - 8000);
    return {
      text: `Fil dans ${channel.team.name} › ${channel.name}\n\n${joinBlocks([messageBlock({ ...root, hidden: hidden(root) }), ...(cut ? [`(${cut} réponses plus anciennes non montrées)`] : []), ...blocks])}`,
      target: { type: "channel", id: channel.id },
    };
  }, { title: "Lire un fil" });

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
          return `[${b.id}] ${b.project.ownerId ? "Mes tâches" : oneLine(b.project.name)} › ${oneLine(b.name)} · ${edit ? "modification" : "lecture"}`;
        })
        .join("\n"),
    };
  }, { title: "Lister les tableaux de tâches" });

  tool("read_board", "Lit un tableau : ses listes et ses cartes actives (200 au plus).", { board_id: id }, async ({ board_id }, ctx) => {
    const access = await getBoardAccess(board_id, ctx.user).catch(() => null);
    if (!access) throw refused();
    const lists = await db.taskList.findMany({
      where: { boardId: board_id },
      orderBy: { position: "asc" },
      include: { cards: { where: ACTIVE_CARD, orderBy: { position: "asc" }, take: MAX_MESSAGES, include: { members: { include: { user: userSel } }, labels: { include: { label: { select: { name: true } } } } } } },
    });
    const hidden = await hiddenCopies(ctx, lists.flatMap((l) => l.cards));
    let n = 0;
    let masked = 0;
    const text = lists
      .map((l) => {
        const cards = l.cards.filter((c) => (hidden(c) ? (masked++, false) : n++ < MAX_MESSAGES));
        return [`## ${oneLine(l.name)} [${l.id}]`, ...cards.map((c) => `- [${c.id}] ${oneLine(c.name)}${c.dueDate ? ` · échéance ${parisDate(c.dueDate)}${c.dueCompleted ? " (terminée)" : ""}` : ""}${c.members.length ? ` · ${c.members.map((m) => m.user.name).join(", ")}` : ""}${c.labels.length ? ` · ${c.labels.map((x) => x.label.name).filter(Boolean).join(", ")}` : ""}`)].join("\n");
      })
      .join("\n\n");
    return { text: `Tableau : ${access.project.ownerId ? "Mes tâches" : access.project.name} › ${access.board.name} (${access.canEdit ? "modification" : "lecture"})\n\n${text || "Aucune liste."}${masked ? `\n\n(${masked} carte${masked > 1 ? "s" : ""} non transmise${masked > 1 ? "s" : ""} : créée${masked > 1 ? "s" : ""} depuis un canal ou une conversation exclus des agents IA.)` : ""}`, target: { type: "board", id: board_id } };
  }, { title: "Lire un tableau" });

  tool("get_card", "Détail d'une carte : description, échéance, membres, checklists, commentaires récents, origine.", { card_id: id }, async ({ card_id }, ctx) => {
    const { card } = await requireCard(card_id, ctx.user, false).catch(() => {
      throw refused();
    });
    if (card.trashedAt || (await hiddenCopies(ctx, [card]))(card)) throw refused();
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
    // Personnes que l'agent peut proposer d'affecter : sans leurs identifiants, propose_card_members était inutilisable.
    const people = ctx.access.canManageTasks ? await db.user.findMany({ where: { id: { in: [...(await assignableIds(full.id))] }, active: true }, orderBy: { name: "asc" }, select: { id: true, name: true } }) : [];
    const lines = [
      `[${full.id}] ${oneLine(full.name)}`,
      `Tableau ${oneLine(full.board.name)} › liste ${oneLine(full.list.name)}${full.archivedAt ? " (archivée)" : ""}`,
      full.dueDate ? `Échéance : ${paris(full.dueDate)}${full.dueCompleted ? " (terminée)" : ""}` : "Sans échéance",
      full.members.length ? `Membres : ${full.members.map((m) => m.user.name).join(", ")}` : "",
      full.labels.length ? `Étiquettes : ${full.labels.map((l) => l.label.name).filter(Boolean).join(", ")}` : "",
      people.length ? `Personnes affectables (propose_card_members) : ${people.map((u) => `${oneLine(u.name)} [${u.id}]`).join(", ")}` : "",
      full.sourceLabel ? `Origine : ${oneLine(full.sourceLabel)}` : "",
      full.description ? `\nDescription :\n${quoted(full.description)}` : "",
      ...full.checklists.map((cl) => `\nChecklist « ${oneLine(cl.name)} » [${cl.id}] :\n${cl.items.map((i) => `- [${i.done ? "x" : " "}] ${oneLine(i.name)} [${i.id}]${i.assignee ? ` · ${i.assignee.name}` : ""}`).join("\n") || "(vide)"}`),
      full.attachments.length ? `\nPièces jointes (non transmises) : ${full.attachments.map((a) => oneLine(a.name)).join(", ")}` : "",
      full.comments.length ? `\nCommentaires récents :\n${full.comments.reverse().map((c) => `${paris(c.createdAt)} · ${c.user?.name ?? "Compte supprimé"} :\n${quoted(c.text)}`).join("\n")}` : "",
    ];
    return { text: lines.filter(Boolean).join("\n"), target: { type: "card", id: full.id } };
  }, { title: "Lire une carte" });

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
      const hidden = await hiddenCopies(ctx, cards);
      const shown = cards.filter((c) => !hidden(c));
      if (!shown.length) return { text: "Aucune carte." };
      return { text: shown.map((c) => `- [${c.id}] ${oneLine(c.name)} · ${oneLine(c.board.name)} › ${oneLine(c.list.name)}${c.dueDate ? ` · échéance ${parisDate(c.dueDate)}${c.dueCompleted ? " (terminée)" : c.dueDate < now ? " (en retard)" : ""}` : ""}`).join("\n") };
    },
    { title: "Mes tâches" },
  );
}
