import { db } from "@/lib/db";
import { formatParis } from "@/lib/utils";
import { channelVisibleWhere } from "@/lib/channel-access-rules";
import { onePerGrant, visibleTokensWhere } from "@/lib/mcp/core";
import { AI_WARNING, channelExcluded } from "@/lib/mcp/rules";
import type { McpAccess, McpSettings } from "@prisma/client";
import { AcceptWarningButton, CreateTokenForm, RevokeMyTokenButton, VisibilityForm } from "@/components/client/mcp-account";

const day = (d: Date) => formatParis(d, { day: "numeric", month: "short", year: "numeric" });

/** Mon compte › Agents IA (lot E1) : rendu seulement pour une personne autorisée, interrupteur ouvert. */
export async function McpAccountSection({ userId, access, settings }: { userId: string; access: McpAccess; settings: McpSettings }) {
  if (!access.warningAcceptedAt)
    return (
      <section className="card space-y-3 p-5">
        <h3 className="font-semibold">Connecter un assistant IA</h3>
        <p className="text-sm">Un administrateur vous a ouvert l’accès aux agents IA (Claude Code, Claude.ai). L’agent lit avec vos droits et ne publie jamais seul.</p>
        <p className="rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-900">{AI_WARNING}</p>
        <AcceptWarningButton />
      </section>
    );
  const [tokens, convs, channels] = await Promise.all([
    db.mcpToken.findMany({ where: visibleTokensWhere(userId), orderBy: { createdAt: "desc" } }),
    db.conversation.findMany({
      where: { members: { some: { userId } } },
      orderBy: { lastMessageAt: "desc" },
      take: 300,
      select: { id: true, title: true, members: { where: { userId: { not: userId } }, select: { user: { select: { name: true } } }, take: 5 } },
    }),
    // Équipes dont la personne est membre, ou publiques : le nom d'un canal d'une équipe privée ne sort pas d'ici.
    db.channel.findMany({ where: { AND: [channelVisibleWhere(userId), { team: { OR: [{ visibility: "PUBLIC" }, { memberships: { some: { userId } } }] } }] }, orderBy: [{ team: { name: "asc" } }, { name: "asc" }], select: { id: true, teamId: true, name: true, team: { select: { name: true } } } }),
  ]);
  const conversations = convs.map((c) => ({ id: c.id, label: c.title || c.members.map((m) => m.user.name).join(", ") || "Conversation" }));
  const chans = channels.filter((c) => !channelExcluded(c, settings)).map((c) => ({ id: c.id, label: `${c.team.name} › ${c.name}` }));
  return (
    <>
      <section className="card space-y-3 p-5">
        <div>
          <h3 className="font-semibold">Conversations visibles par l’agent</h3>
          <p className="text-sm text-muted">L’agent ne voit jamais plus que vous. Les canaux exclus par l’administrateur ne sont jamais proposés.</p>
        </div>
        <VisibilityForm visibility={access.visibility} conversations={conversations} channels={chans} selectedConversations={access.selectedConversationIds} selectedChannels={access.selectedChannelIds} />
      </section>
      <section className="card space-y-3 p-5">
        <div>
          <h3 className="font-semibold">Jetons et connexions</h3>
          <p className="text-sm text-muted">
            Droits accordés par l’administrateur : lecture{access.canPropose ? ", propositions de messages" : ""}{access.canManageTasks ? ", création et modification de tâches" : ""}. Pour Claude.ai, ajoutez le connecteur IsoTeams depuis Claude : la connexion apparaîtra ici.
          </p>
        </div>
        <CreateTokenForm />
        {tokens.length > 0 && (
          <ul className="divide-y divide-line rounded-md border border-line">
            {onePerGrant(tokens).map((t) => (
              <li key={t.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-sm">
                <span>
                  {t.name}{" "}
                  <span className="text-xs text-muted">
                    ({t.kind === "personal" ? "jeton personnel" : "connexion Claude"} · créé le {day(t.createdAt)} · expire le {day(t.expiresAt)} · {t.lastUsedAt ? `utilisé le ${day(t.lastUsedAt)}` : "jamais utilisé"})
                  </span>
                </span>
                <RevokeMyTokenButton tokenId={t.id} label={t.name} />
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}
