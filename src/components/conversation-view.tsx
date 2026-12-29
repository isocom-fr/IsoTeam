import Link from "next/link";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { conversationTitle, getConversationForUser, otherMembers, unhideConversation } from "@/lib/chat";
import { dayLabel } from "@/lib/utils";
import { Avatar, FileChip } from "@/components/ui";
import { RichBody } from "@/components/rich-body";
import { PinnedBar } from "@/components/pinned-bar";
import { DetailsButton, DetailsPanel } from "@/components/details-panel";
import { editSource, htmlToText, sanitizeRich } from "@/lib/rich";
import { ScheduledList } from "@/components/client/schedule";
import { plainText } from "@/lib/emojis";
import { todayAbsences, withAbsence } from "@/lib/absences";
import { pollInclude, pollView } from "@/lib/poll-view";
import { PollCard } from "@/components/client/poll";
import { currentStatus } from "@/lib/status";
import { effectivePresence, PRESENCES, typingNames } from "@/lib/presence";
import { MuteToggle } from "@/components/client/lotb";
import { ConversationSearch, GroupTitle } from "@/components/client/conversation-tools";
import { ConversationHeaderMenu } from "@/components/client/chat";
import { ConversationShared, type SharedType } from "@/components/conversation-shared";
import { ProfileCardTrigger } from "@/components/client/presence";
import { IconBack } from "@/components/icons";
import { ConvAvatar } from "@/components/conv-avatar";
import { MarkRead, ParticipantsMenu, AddPeopleForm } from "@/components/client/chat";
import { ChatComposer } from "@/components/client/chat-composer";
import { ProposalSlot } from "@/components/proposals";
import { ChatBubble, DeletedNotice } from "@/components/client/message-actions";
import { Reactions } from "@/components/client/reactions";
import { AutoRefresh, LocalTime, RefreshAfter } from "@/components/client/misc";
import { ConversationScroller, LoadMore, UnreadMarks } from "@/components/client/history";
import { historyWindow, MAX_WINDOW } from "@/lib/history";

const GROUP_MS = 5 * 60 * 1000;

/**
 * Conversation complète (en-tête, messages, réactions, saisie). Utilisée par Messages et par le volet de droite des Notifications.
 * `focusId` : message à mettre en évidence et à faire défiler à l'écran (au lieu du bas de la conversation).
 */
export async function ConversationView({
  id,
  backHref = "/conversations",
  backLabel = "Retour aux conversations",
  focusId,
  openHref,
  range = {},
  linkBase,
  details = false,
  tab = "conversation",
  shared = { type: "recents", q: "" },
}: {
  id: string;
  backHref?: string;
  backLabel?: string;
  focusId?: string | null;
  /** Fenêtre d'historique demandée par l'adresse : depuis / jusqu'à (dates ISO) */
  range?: { depuis?: string; jusqua?: string };
  /** Adresse de la vue (avec ses paramètres) à laquelle ajouter depuis / jusqua ; par défaut /conversations/<id> */
  linkBase?: string;
  /** Lien « Ouvrir dans Conversation » (affiché depuis Activité) */
  openHref?: string;
  /** Panneau Détails ouvert (?details=1, page Messages seulement) */
  details?: boolean;
  /** Onglet de l'en-tête (lot D3) : Conversation ou Partagé (page Messages seulement) */
  tab?: "conversation" | "partage";
  shared?: { type: SharedType; q: string };
}) {
  const user = await requireUser();
  const conv = await getConversationForUser(id, user.id);
  // Conversation masquée rouverte (recherche, Ctrl+K, lien) : elle revient dans la liste.
  // Sauf dans les secondes qui suivent « Masquer » : la page encore ouverte se recharge une dernière fois.
  if (conv.members.some((m) => m.userId === user.id && m.hiddenAt)) await unhideConversation(id, user.id);
  const me = conv.members.find((m) => m.userId === user.id);
  // Historique partagé à l'ajout (lot C3) : rien avant historyFrom pour cette personne.
  const visible = { conversationId: id, OR: [{ deletedAt: null }, { deletedById: user.id }], ...(me?.historyFrom ? { AND: [{ createdAt: { gte: me.historyFrom } }] } : {}) };
  // Réglage « À l'ouverture d'une conversation, m'amener au : message le plus récent » (lot D4) : pas de saut au premier non lu.
  const latest = user.openAt === "latest";
  const fenetre = await historyWindow({ visible, userId: user.id, lastReadAt: latest ? null : (me?.lastReadAt ?? null), focusId: focusId ?? null, range });
  const [messages, users] = await Promise.all([
    db.chatMessage.findMany({
      where: { ...visible, createdAt: { gte: fenetre.from, ...(fenetre.to ? { lte: fenetre.to } : {}) } },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      take: MAX_WINDOW,
      include: {
        author: { select: { id: true, name: true, avatarColor: true } },
        reactions: { include: { user: { select: { id: true, name: true } } } },
        saved: { where: { userId: user.id }, select: { id: true } },
        files: { select: { id: true, name: true, mimeType: true, size: true } },
        poll: { include: pollInclude },
      },
    }),
    db.user.findMany({ where: { active: true }, orderBy: { name: "asc" }, select: { id: true, name: true, avatarColor: true, title: true } }),
  ]);
  const base = linkBase ?? `/conversations/${id}`;
  const withParams = (p: Record<string, string>) => `${base}${base.includes("?") ? "&" : "?"}${new URLSearchParams(p)}`;
  const olderHref = fenetre.olderAnchor ? withParams({ depuis: fenetre.olderAnchor.toISOString(), ...(fenetre.to ? { jusqua: fenetre.to.toISOString() } : {}) }) : null;
  const newerHref = fenetre.newerAnchor ? withParams({ depuis: fenetre.from.toISOString(), jusqua: fenetre.newerAnchor.toISOString() }) : null;
  const scheduled = await db.scheduledMessage.findMany({
    where: { conversationId: id, authorId: user.id, OR: [{ sentAt: null }, { error: { not: null } }] },
    orderBy: { sendAt: "asc" },
    take: 20,
  });
  const others = otherMembers(conv, user.id);
  const title = conversationTitle(conv, user.id);
  const otherUser = !conv.isGroup && others[0] ? conv.members.find((m) => m.userId === others[0].id)!.user : null;
  const otherAbsence = otherUser && otherUser.id !== user.id ? (await todayAbsences([otherUser.id])).get(otherUser.id) : undefined;
  const otherStatus = otherUser ? withAbsence(currentStatus(otherUser), otherAbsence) : null;
  const subtitle = conv.isGroup
    ? `${conv.members.filter((m) => m.user.active).length} participants`
    : [otherUser && otherUser.id !== user.id ? PRESENCES[effectivePresence(otherUser)].label : null, otherStatus?.locationLabel, otherStatus?.message ? `« ${otherStatus.message} »` : null, others[0]?.title].filter(Boolean).join(" · ");
  const typing = typingNames(conv.members, user.id);
  // Statuts que leurs auteurs veulent montrer à qui leur écrit (lot C4, « Afficher quand des personnes m'écrivent »).
  const writeStatuses = conv.members
    .filter((m) => m.userId !== user.id && m.user.statusShowOnWrite)
    .map((m) => ({ name: m.user.name, message: currentStatus(m.user).message }))
    .filter((s): s is { name: string; message: string } => !!s.message);
  // Confirmations de lecture : qui a vu jusqu'où (seenAt ne recule jamais, même après « marquer comme non lu »).
  // Comptes désactivés écartés : ils ne liront plus, et « Vu » par tous n'arrivait jamais.
  const readers = conv.members.filter((m) => m.userId !== user.id && m.user.active).map((m) => ({ name: m.user.name, seenAt: m.seenAt }));
  const seenBy = (at: Date) => readers.filter((r) => r.seenAt >= at);
  // Épinglés lus dans la base (audit du 23/12/2026) : un épinglé plus ancien que les messages affichés reste dans la barre.
  const pinned = await db.chatMessage.findMany({
    where: { conversationId: id, pinnedAt: { not: null }, deletedAt: null, ...(me?.historyFrom ? { createdAt: { gte: me.historyFrom } } : {}) },
    orderBy: { pinnedAt: "desc" },
    take: 20,
    select: { id: true, body: true, createdAt: true, author: { select: { name: true } } },
  });
  const shownIds = new Set(messages.map((m) => m.id));
  const toPerson = (u: { id: string; name: string; avatarColor: string; title: string | null }) => ({ id: u.id, name: u.name, color: u.avatarColor, title: u.title });
  const members = conv.members.map((m) => toPerson(m.user));
  const names = conv.members.map((m) => m.user.name);
  const mentions = conv.members.filter((x) => x.userId !== user.id && x.user.active).map((x) => ({ id: x.user.id, label: x.user.name, color: x.user.avatarColor }));
  const days = messages.map((m) => dayLabel(m.createdAt));
  // Panneau Détails : 5 derniers fichiers (dans l'historique visible par la personne).
  const recentFiles = details
    ? await db.chatFile.findMany({
        where: { conversationId: id, message: { deletedAt: null, ...(me?.historyFrom ? { createdAt: { gte: me.historyFrom } } : {}) } },
        orderBy: { createdAt: "desc" },
        take: 5,
        select: { id: true, name: true, mimeType: true, size: true, createdAt: true },
      })
    : [];
  const last = messages.at(-1) ?? null;
  const sections = await db.conversationSection.findMany({ where: { userId: user.id }, orderBy: { position: "asc" }, select: { id: true, name: true } });

  return (
    <div data-conv-detail className="flex min-h-0 flex-1 flex-col">
      {/* En-tête de 60 px sur le fond de la zone des messages, titre 18 px gras (lot D5). */}
      <div className="flex h-[60px] shrink-0 items-center gap-3 bg-canvas px-3 sm:px-5">
        <Link href={backHref} className="rounded p-1 text-muted hover:bg-black/5 md:hidden" aria-label={backLabel}><IconBack width={20} height={20} /></Link>
        <ConvAvatar isGroup={conv.isGroup} others={others} size={32} card photoId={conv.photoAt ? `${conv.id}?v=${conv.photoAt.getTime()}` : null} />
        <div className="min-w-0 flex-1">
          {conv.isGroup ? <GroupTitle conversationId={conv.id} title={title} custom={conv.title} /> : <h2 className="truncate text-[18px] font-bold">{title}</h2>}
          {subtitle && <p className="truncate text-xs text-muted">{subtitle}</p>}
        </div>
        {openHref && (
          <Link href={openHref} className="hidden shrink-0 rounded px-2 py-1 text-sm text-navy hover:bg-black/5 sm:block">
            Ouvrir dans Conversation
          </Link>
        )}
        <ConversationSearch conversationId={conv.id} />
        {/* Téléphone : sourdine et Détails passent dans « … », pour laisser la place au nom de la conversation. */}
        <span className="hidden sm:block"><MuteToggle kind="conversation" id={conv.id} muted={!!me?.mutedAt} /></span>
        <ParticipantsMenu conversationId={conv.id} isGroup={conv.isGroup} title={conv.title} hasPhoto={!!conv.photoAt} members={members} people={users.filter((u) => u.id !== user.id).map(toPerson)} />
        <ConversationHeaderMenu
          conversationId={conv.id}
          isGroup={conv.isGroup}
          muted={!!me?.mutedAt}
          sectionId={me?.sectionId ?? null}
          sections={sections}
          members={conv.members.map((m) => ({ id: m.userId, name: m.user.name }))}
          meId={user.id}
          detailsHref={linkBase ? null : `/conversations/${conv.id}?details=1`}
        />
        {!linkBase && <span className="hidden sm:block"><DetailsButton href={details ? `/conversations/${conv.id}` : `/conversations/${conv.id}?details=1`} open={details} /></span>}
      </div>
      {!linkBase && (
        <nav className="flex shrink-0 gap-5 border-b border-line bg-canvas px-3 text-[14px] sm:px-5" aria-label="Onglets de la conversation">
          {(
            [
              ["conversation", "Conversation", `/conversations/${conv.id}`],
              ["partage", "Partagé", `/conversations/${conv.id}/partage`],
            ] as const
          ).map(([k, label, h]) => (
            <Link key={k} href={h} aria-current={tab === k ? "page" : undefined} className={`-mb-px border-b-[3px] pb-2 pt-1 ${tab === k ? "border-navy font-semibold text-text" : "border-transparent text-muted hover:text-text"}`}>
              {label}
            </Link>
          ))}
        </nav>
      )}
      {tab === "partage" ? (
        <ConversationShared conversationId={conv.id} historyFrom={me?.historyFrom ?? null} type={shared.type} q={shared.q} />
      ) : (
      <>

      <div className="flex min-h-0 flex-1">
      <div className="flex min-w-0 flex-1 flex-col">
      <PinnedBar items={pinned.map((p) => ({ id: p.id, href: shownIds.has(p.id) ? `#msg-${p.id}` : `/conversations/${conv.id}?m=${p.id}`, author: p.author.name, text: plainText(p.body).slice(0, 140), at: p.createdAt.toISOString(), kind: "chat" as const }))} />
      <div data-scroll className="scrollbar-thin min-h-0 flex-1 overflow-y-auto bg-canvas">
        {/* Journal : un lecteur d'écran annonce les nouveaux messages. */}
        <div role="log" aria-live="polite" aria-relevant="additions" aria-label="Messages" className="mx-auto flex max-w-[798px] flex-col px-3 py-4 sm:px-6">
          {olderHref ? (
            <LoadMore key={olderHref} href={olderHref} label="Messages plus anciens" className="mb-2" />
          ) : (
            messages.length > 0 && <p className="py-2 text-center text-xs text-muted">Début de la conversation</p>
          )}
          {messages.length === 0 && <p className="py-10 text-center text-sm text-muted">Aucun message. Écrivez le premier !</p>}
          {messages.map((m, i) => {
            const prev = messages[i - 1];
            const newDay = i === 0 || days[i] !== days[i - 1];
            if (m.kind === "system")
              return (
                // Ligne système (ajout, départ, nouveau nom ou image du groupe) : ni bulle, ni actions, ni non-lu.
                <div key={m.id} id={`msg-${m.id}`} data-at={m.createdAt.getTime()} className="mt-3">
                  {newDay && (
                    <p className="my-3 text-center text-[12px] text-muted">{days[i]}</p>
                  )}
                  <p className="text-center text-xs text-muted">
                    {m.body} · <LocalTime iso={m.createdAt.toISOString()} mode="time" />
                  </p>
                </div>
              );
            const grouped = !newDay && prev && prev.kind !== "system" && prev.authorId === m.authorId && m.createdAt.getTime() - prev.createdAt.getTime() < GROUP_MS;
            const mine = m.authorId === user.id;
            const byEmoji = new Map<string, { count: number; mine: boolean; names: string[] }>();
            for (const r of m.reactions) {
              const e = byEmoji.get(r.emoji) ?? { count: 0, mine: false, names: [] };
              e.count++;
              e.mine ||= r.user.id === user.id;
              e.names.push(r.user.id === user.id ? "Vous" : r.user.name);
              byEmoji.set(r.emoji, e);
            }
            const reactions = [...byEmoji].map(([emoji, v]) => ({ emoji, ...v }));
            const seen = mine ? seenBy(m.createdAt) : [];
            const allSeen = readers.length > 0 && seen.length === readers.length;
            return (
              <div key={m.id} id={`msg-${m.id}`} data-at={m.createdAt.getTime()} data-other={mine ? undefined : "1"} data-own={mine && !m.deletedAt ? m.id : undefined} data-focus={focusId === m.id || undefined} className={`msg-gap scroll-mt-16 rounded-lg transition-colors data-[focus]:bg-navy-50/60 ${grouped ? "mt-0.5" : "mt-3"}`}>
                {newDay && (
                  <p className="my-3 text-center text-[12px] text-muted">{days[i]}</p>
                )}
                <div className={`flex gap-2 ${mine ? "justify-end" : ""}`}>
                  {!mine && <div className="msg-av w-8 shrink-0">{!grouped && <Avatar id={m.author.id} name={m.author.name} color={m.author.avatarColor} size={32} card />}</div>}
                  <div className={`flex min-w-0 max-w-[85%] flex-col sm:max-w-[75%] ${mine ? "items-end" : "items-start"}`}>
                    {!grouped && (
                      <p className="mb-0.5 px-1 text-[12px] text-muted">
                        {!mine && <span className="mr-2 text-text"><ProfileCardTrigger id={m.author.id} inline>{m.author.name}</ProfileCardTrigger></span>}
                        <LocalTime iso={m.createdAt.toISOString()} />
                      </p>
                    )}
                    {m.deletedAt ? (
                      <div className="rounded-lg border border-dashed border-line bg-white/60 px-3 py-2">
                        <DeletedNotice id={m.id} kind="chat" deletedAt={m.deletedAt.toISOString()} label="Vous avez supprimé ce message." />
                      </div>
                    ) : (
                      <>
                        <ChatBubble id={m.id} conversationId={conv.id} source={mine && !m.poll ? editSource(m) : null} mine={mine} pinned={!!m.pinnedAt} saved={m.saved.length > 0} text={plainText(m.body)} author={m.author.name} date={m.createdAt.toISOString()} header={!grouped}
                          readBy={mine && conv.isGroup ? { names: seen.map((r) => r.name), total: readers.length } : undefined}
                          status={mine ? (
                            <span className="mb-0.5 shrink-0 text-muted" title={seen.length ? `Vu par ${seen.map((r) => r.name).join(", ")}` : "Envoyé"} aria-label={allSeen ? "Vu" : seen.length ? `Vu par ${seen.length}` : "Envoyé"}>
                              {allSeen ? (
                                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12Z" /><circle cx="12" cy="12" r="2.8" /></svg>
                              ) : (
                                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="m8 12.5 2.7 2.7L16.5 9.5" /></svg>
                              )}
                            </span>
                          ) : undefined}>
                          <div className={`min-w-0 rounded-md px-[15px] pb-2 pt-1.5 text-[14px] ${mine ? "bg-bubble-me" : "bg-bubble"} ${m.important ? "border-l-4 border-red-600" : ""}`}>
                            {m.important && <p className="text-[11px] font-bold uppercase tracking-wide text-red-700">Important !</p>}
                            {m.poll ? (
                              <PollCard poll={pollView(m.poll, user.id)} />
                            ) : (
                              !(m.files.length > 0 && m.html === null && m.body.startsWith("📎 ")) && <RichBody body={m.body} html={m.html} names={names} />
                            )}
                            {m.files.length > 0 && (
                              <div className="mt-1.5 flex flex-wrap gap-2">
                                {m.files.map((f) => <FileChip key={f.id} file={f} href={`/api/files/${f.id}`} />)}
                              </div>
                            )}
                            {(m.editedAt || m.pinnedAt || m.saved.length > 0) && (
                              <p className="mt-0.5 space-x-2 text-[11px] text-muted">
                                {m.editedAt && <span>(modifié)</span>}
                                {m.pinnedAt && <span>📌 Épinglé</span>}
                                {m.saved.length > 0 && <span>🔖 Enregistré</span>}
                              </p>
                            )}
                          </div>
                        </ChatBubble>
                        <div className={mine ? "pr-[22px]" : ""}><Reactions messageId={m.id} reactions={reactions} canReact kind="chat" align={mine ? "right" : "left"} /></div>
                      </>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
          {newerHref && (
            <div className="mt-3 flex flex-wrap justify-center gap-2">
              <LoadMore key={newerHref} href={newerHref} label="Messages plus récents" auto={false} />
              <Link href={base} className="rounded-md px-3 py-1.5 text-sm font-semibold text-navy hover:bg-black/5">Aller au plus récent</Link>
            </div>
          )}
          <UnreadMarks key={conv.id} readAt={me?.lastReadAt?.toISOString() ?? null} mode="first" />
          <ConversationScroller key={`${conv.id}:${focusId ?? ""}`} firstId={messages[0]?.id ?? "vide"} lastId={last?.id ?? "vide"} focusId={focusId} unreadId={fenetre.firstUnreadId} />
        </div>
      </div>

      <div className="shrink-0 bg-canvas px-3 pb-3 pt-1 sm:px-6">
        {/* Zone de saisie centrée, 750 px au plus, alignée sur la colonne des messages (lot D5). */}
        <div className="mx-auto max-w-[750px]">
          <p className="h-5 px-1 text-xs italic text-muted" aria-live="polite">
            {typing.length > 0 && `${typing.join(", ")} ${typing.length > 1 ? "sont" : "est"} en train d’écrire…`}
          </p>
          {writeStatuses.map((s) => (
            <p key={s.name} className="mb-1 flex items-start gap-2 rounded-md border border-line bg-card px-3 py-1.5 text-xs">
              <span aria-hidden="true">💬</span>
              <span className="min-w-0"><span className="font-semibold">{s.name}</span> : {s.message}</span>
            </p>
          ))}
          <ScheduledList items={scheduled.map((x) => ({ id: x.id, sendAt: x.sendAt.toISOString(), text: plainText(htmlToText(sanitizeRich(x.html))), error: x.error, html: sanitizeRich(x.html), important: x.important, subject: null, conversationId: conv.id, channelId: null }))} />
          {otherUser && otherUser.active && otherStatus?.away && (
            <p className="mx-auto mb-2 flex max-w-[750px] items-start gap-2 rounded-md bg-amber-50 px-3 py-2 text-[13px] text-amber-900" role="status">
              <span aria-hidden>🌴</span>
              <span>
                <b>{otherUser.name.split(" ")[0]}</b> : {otherStatus.absenceLabel?.replace(/\.$/, "")}.{otherAbsence?.message ? <> « {otherAbsence.message} »</> : null}
              </span>
            </p>
          )}
          {otherUser && !otherUser.active ? (
            <p className="rounded-md border border-line bg-paper px-4 py-3 text-center text-sm text-muted" role="status">
              {otherUser.deletedAt ? "Ce compte a été supprimé" : "Ce compte est désactivé"} : vous ne pouvez plus envoyer de messages à {otherUser.name}. L’historique reste consultable.
            </p>
          ) : (
            <>
              <ProposalSlot userId={user.id} where={{ conversationId: conv.id }} />
              <ChatComposer conversationId={conv.id} mentions={mentions} placeholder="Taper un message" latestHref={newerHref ? base : null} />
            </>
          )}
        </div>
      </div>
      </div>
      {details && (
        <DetailsPanel
          closeHref={`/conversations/${conv.id}`}
          people={members}
          pinned={pinned.map((p) => ({ id: p.id, href: `/conversations/${conv.id}?m=${p.id}`, author: p.author.name, text: plainText(p.body).slice(0, 140) }))}
          files={recentFiles.map((f) => ({ ...f, href: `/api/files/${f.id}` }))}
          addPeople={<AddPeopleForm conversationId={conv.id} isGroup={conv.isGroup} candidates={users.filter((u) => u.id !== user.id && !members.some((m) => m.id === u.id)).map(toPerson)} />}
        />
      )}
      </div>
      <MarkRead conversationId={conv.id} lastId={last?.id ?? null} upTo={last?.createdAt.toISOString() ?? null} />
      </>
      )}
      <AutoRefresh scope={`c:${conv.id}`} />
      {/* Frappe : l'indication expire au bout de 8 s sans changement en base, une relecture la fait disparaître. */}
      {typing.length > 0 && <RefreshAfter ms={8500} stamp={conv.members.map((m) => m.typingAt?.getTime() ?? 0).join(",")} />}
    </div>
  );
}
