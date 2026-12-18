import Link from "next/link";
import { Suspense } from "react";
import { loadActivity, type ActivityItem as Item } from "@/lib/activity";
import { ActivityTools, MarkActivityRead, ActivityItemMenu } from "@/components/client/activity";
import { requireUser } from "@/lib/session";
import { Avatar, EmptyState, PageSkeleton } from "@/components/ui";
import { ThreadView } from "@/components/thread-view";
import { ConversationView } from "@/components/conversation-view";
import { TaskCardPane } from "@/components/task-card-pane";
import { ProposalSlot } from "@/components/proposals";
import { LocalTime } from "@/components/client/misc";

export const metadata = { title: "Activité" };

const FILTERS = [
  ["tout", "Tout"],
  ["non-lus", "Non lus"],
  ["mentions", "@Mentions"],
  ["reponses", "Réponses"],
  ["reactions", "Réactions"],
  ["messages", "Messages"],
  ["equipes", "Équipes"],
  ["taches", "Tâches"],
] as const;

function keep(i: Item, filtre: string) {
  switch (filtre) {
    case "non-lus": return !i.read;
    case "mentions": return i.kind === "mention";
    case "reponses": return i.kind === "reponse";
    case "reactions": return i.kind === "reaction";
    case "messages": return i.source === "message";
    case "equipes": return i.source === "equipe";
    case "taches": return i.source === "tache";
    default: return true;
  }
}

function verb(i: Item) {
  if (i.verb) return i.verb;
  const first = i.who.name.split(" ")[0];
  if (i.kind === "mention") return i.via ? `${first} a mentionné @${i.via}` : `${first} vous a mentionné`;
  if (i.kind === "reponse") return `${first} a répondu au message`;
  if (i.kind === "publication") return `${first} a publié un nouveau message`;
  return `${first} a réagi à votre message`;
}

async function Activity({ searchParams }: { searchParams: PageProps<"/activite">["searchParams"] }) {
  const sp = await searchParams;
  const filtre = typeof sp.filtre === "string" ? sp.filtre : "tout";
  const fil = typeof sp.fil === "string" ? sp.fil : null;
  const user = await requireUser();
  // Période affichée : 30 jours, élargie de 30 en 30 par « Plus anciens » (?jours=).
  const jours = Math.min(360, Math.max(30, Number(typeof sp.jours === "string" ? sp.jours : 30) || 30));
  const all = await loadActivity(user, { days: jours });
  const items = all.filter((i) => keep(i, filtre));
  const unreadCount = all.filter((i) => !i.read).length;
  // À l'ouverture d'un fil, ses notifications non lues passent en lu.
  const openedKeys = fil ? all.filter((i) => i.threadId === fil && !i.read).map((i) => i.key) : [];
  const selected = fil ?? null;
  const selectedCard = fil?.startsWith("t:") ? fil.slice(2) : null;
  const selectedConv = fil?.startsWith("c:") ? (all.find((i) => i.threadId === fil) ?? null) : null;
  const focus = typeof sp.m === "string" && /^[a-z0-9]{6,40}$/.test(sp.m) ? sp.m : null;
  const href = (f: string, t?: string, m?: string, j = jours) => `/activite?filtre=${f}${t ? `&fil=${t}` : ""}${m ? `&m=${m}` : ""}${j !== 30 ? `&jours=${j}` : ""}`;

  return (
    <div className="flex min-h-0 flex-1">
      <aside className={`${selected ? "hidden md:flex" : "flex"} w-full shrink-0 flex-col border-r border-line bg-panel md:w-[380px]`}>
        <div className="px-4 pb-2 pt-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h1 className="screen-title">Activité</h1>
            <ActivityTools hasUnread={unreadCount > 0} />
          </div>
          <div className="mt-3 flex flex-wrap gap-1.5">
            {FILTERS.map(([v, l]) => (
              <Link
                key={v}
                href={href(v)}
                className={`flex h-6 items-center rounded-full border px-2.5 text-xs transition ${filtre === v ? "border-navy bg-navy text-white" : "border-line bg-transparent hover:border-text/40"}`}
              >
                {l}
              </Link>
            ))}
          </div>
        </div>
        <ul id="activity-list" className="scrollbar-thin min-h-0 flex-1 overflow-y-auto px-2 pb-4">
          {(filtre === "tout" || filtre === "taches") && (
            <li className="pt-2 empty:hidden">
              <ProposalSlot userId={user.id} where={{ cardId: { not: null } }} cards />
            </li>
          )}
          {items.length === 0 && (
            <li className="p-4">
              <EmptyState title={filtre === "non-lus" ? "Tout est lu" : filtre === "taches" ? "Aucune notification de tâche" : "Rien de neuf"}>
                {filtre === "non-lus"
                  ? "Aucune notification non lue."
                  : filtre === "taches"
                    ? "Affectations, commentaires, mentions et déplacements des cartes que vous suivez (30 derniers jours) apparaîtront ici."
                    : "Les réponses, mentions, réactions et nouvelles publications des canaux suivis (30 derniers jours) apparaîtront ici."}
              </EmptyState>
            </li>
          )}
          {items.map((i) => {
            const active = selected === i.threadId && (!i.messageId || !focus || focus === i.messageId);
            return (
              <li key={i.key} data-row data-filter-text={`${i.who.name} ${i.text} ${i.team} ${i.channel}`} data-unread={!i.read || undefined} className="group/item relative">
                <ActivityItemMenu activityKey={i.key} read={i.read} channelId={i.channelId} conversationId={i.conversationId ?? (i.threadId.startsWith("c:") ? i.threadId.slice(2) : undefined)}>
                <Link
                  href={href(filtre, i.threadId, i.messageId)}
                  className={`mb-1 flex gap-3 rounded-md px-3 py-2.5 pr-8 transition ${active ? "bg-white" : "hover:bg-white"}`}
                >
                  <span className="relative shrink-0">
                    <Avatar id={i.who.id} name={i.who.name} color={i.who.avatarColor} size={36} />
                    <span className="absolute -bottom-1 -right-1 flex h-4 w-4 items-center justify-center rounded-full bg-white text-[10px] shadow">
                      {i.kind === "reaction" ? i.emoji : i.kind === "mention" ? <span className="text-coral-700">@</span> : i.kind === "publication" ? <span className="text-navy">≡</span> : i.kind === "commentaire" ? <span className="text-navy">💬</span> : i.kind === "affectation" ? <span className="text-navy">+</span> : i.kind === "deplacement" ? <span className="text-navy">→</span> : i.kind === "echeance" ? <span className="text-navy">⏰</span> : i.kind === "rappel" ? <span className="text-navy">🔔</span> : <span className="text-navy">↩</span>}
                    </span>
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-baseline justify-between gap-2">
                      <span className="truncate text-[13px] font-normal">
                        {!i.read && <span className="mr-1.5 inline-block h-2 w-2 rounded-full bg-coral align-middle" aria-label="Non lu" />}
                        {verb(i)}
                      </span>
                      <span className="shrink-0 text-[11.5px] text-muted"><LocalTime iso={i.at.toISOString()} mode="list" /></span>
                    </span>
                    <span className="line-clamp-2 text-[13px] text-text/85">{i.text}</span>
                    <span className="block truncate text-[11.5px] uppercase tracking-wide text-muted">{i.team} › <span className="normal-case">{i.channel}</span></span>
                  </span>
                </Link>
                </ActivityItemMenu>
              </li>
            );
          })}
          <li className="py-3 text-center">
            {jours < 360 ? (
              <Link href={href(filtre, fil ?? undefined, focus ?? undefined, jours + 30)} scroll={false} className="text-sm font-semibold text-navy hover:underline">
                Plus anciens (au-delà de {jours} jours)
              </Link>
            ) : (
              <span className="text-xs text-muted">Notifications des 12 derniers mois</span>
            )}
          </li>
        </ul>
      </aside>
      {fil && <MarkActivityRead threadId={fil} keys={openedKeys} />}
      <section className={`${selected ? "flex" : "hidden md:flex"} min-w-0 flex-1 flex-col`}>
        {selectedCard ? (
          <TaskCardPane cardId={selectedCard} viewer={user} backHref={href(filtre)} />
        ) : selectedConv ? (
          <ConversationView
            id={selectedConv.conversationId!}
            focusId={focus}
            backHref={href(filtre)}
            backLabel="Retour aux notifications"
            openHref={`/conversations/${selectedConv.conversationId}`}
            range={{ depuis: typeof sp.depuis === "string" ? sp.depuis : undefined, jusqua: typeof sp.jusqua === "string" ? sp.jusqua : undefined }}
            linkBase={href(filtre, fil ?? undefined)}
          />
        ) : selected ? (
          <ThreadView threadId={selected} viewerId={user.id} backHref={href(filtre)} backLabel="Retour aux notifications" />
        ) : (
          <div className="flex flex-1 items-center justify-center p-8">
            <EmptyState title="Sélectionnez une notification">Le fil de discussion s’affichera ici.</EmptyState>
          </div>
        )}
      </section>
    </div>
  );
}

export default function ActivityPage(props: PageProps<"/activite">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Activity searchParams={props.searchParams} />
    </Suspense>
  );
}
