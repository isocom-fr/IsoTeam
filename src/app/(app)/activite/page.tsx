import Link from "next/link";
import { Suspense } from "react";
import { loadActivity, type ActivityItem as Item } from "@/lib/activity";
import { ActivityTools, MarkActivityRead, ActivityItemMenu } from "@/components/client/activity";
import { requireUser } from "@/lib/session";
import { Avatar, EmptyState, PageSkeleton } from "@/components/ui";
import { ThreadView } from "@/components/thread-view";
import { LocalTime } from "@/components/client/misc";

export const metadata = { title: "Notifications" };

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
  const first = i.who.name.split(" ")[0];
  if (i.kind === "mention") return i.via ? `${first} a mentionné @${i.via}` : `${first} vous a mentionné`;
  if (i.kind === "reponse") return `${first} a répondu au message`;
  return `${first} a réagi à votre message`;
}

/** Notification d'une conversation : rappel du message et accès à la conversation. */
function ConversationPreview({ item, backHref }: { item: Item; backHref: string }) {
  return (
    <div className="flex flex-1 flex-col">
      <div className="flex items-center gap-2 border-b border-line bg-white px-4 py-3">
        <Link href={backHref} className="text-sm text-muted hover:text-text md:hidden">← Retour</Link>
        <h2 className="truncate font-display font-bold text-navy">{item.channel}</h2>
      </div>
      <div className="flex flex-1 flex-col items-center justify-center gap-4 p-8">
        <div className="card w-full max-w-lg p-4">
          <p className="mb-2 flex items-center gap-2 text-sm">
            <Avatar name={item.who.name} color={item.who.avatarColor} size={24} />
            <span className="font-semibold">{verb(item)}</span>
            <span className="ml-auto text-xs text-muted"><LocalTime iso={item.at.toISOString()} mode="datetime" /></span>
          </p>
          <p className="whitespace-pre-wrap text-sm">{item.text}</p>
        </div>
        <Link href={`/conversations/${item.conversationId}`} className="btn btn-primary">Ouvrir la conversation</Link>
      </div>
    </div>
  );
}

async function Activity({ searchParams }: { searchParams: PageProps<"/activite">["searchParams"] }) {
  const sp = await searchParams;
  const filtre = typeof sp.filtre === "string" ? sp.filtre : "tout";
  const fil = typeof sp.fil === "string" ? sp.fil : null;
  const user = await requireUser();
  const all = await loadActivity(user);
  const items = all.filter((i) => keep(i, filtre));
  const unreadCount = all.filter((i) => !i.read).length;
  // À l'ouverture d'un fil, ses notifications non lues passent en lu.
  const openedKeys = fil ? all.filter((i) => i.threadId === fil && !i.read).map((i) => i.key) : [];
  const selected = fil ?? null;
  const selectedConv = fil?.startsWith("c:") ? (all.find((i) => i.threadId === fil) ?? null) : null;
  const href = (f: string, t?: string) => `/activite?filtre=${f}${t ? `&fil=${t}` : ""}`;

  return (
    <div className="flex min-h-0 flex-1">
      <aside className={`${selected ? "hidden md:flex" : "flex"} w-full shrink-0 flex-col border-r border-line bg-panel md:w-[380px]`}>
        <div className="px-4 pb-2 pt-4">
          <div className="flex items-center justify-between gap-2">
            <h1 className="font-display text-lg font-bold text-navy">Notifications</h1>
            <ActivityTools hasUnread={unreadCount > 0} />
          </div>
          <div className="mt-3 flex flex-wrap gap-1.5">
            {FILTERS.map(([v, l]) => (
              <Link
                key={v}
                href={href(v)}
                className={`rounded-full border px-3 py-1 text-xs transition ${filtre === v ? "border-navy bg-navy text-white" : "border-line bg-white hover:bg-paper"}`}
              >
                {l}
              </Link>
            ))}
          </div>
        </div>
        <ul className="scrollbar-thin min-h-0 flex-1 overflow-y-auto px-2 pb-4">
          {items.length === 0 && (
            <li className="p-4">
              <EmptyState title={filtre === "non-lus" ? "Tout est lu" : filtre === "taches" ? "Pas encore de tâches" : "Rien de neuf"}>
                {filtre === "non-lus"
                  ? "Aucune notification non lue."
                  : filtre === "taches"
                    ? "Les notifications des cartes (affectations, commentaires, échéances) apparaîtront ici avec le module Tâches."
                    : "Les réponses, mentions et réactions des 30 derniers jours apparaîtront ici."}
              </EmptyState>
            </li>
          )}
          {items.map((i) => {
            const active = selected === i.threadId;
            return (
              <li key={i.key} data-unread={!i.read || undefined} className="group/item relative">
                <Link
                  href={href(filtre, i.threadId)}
                  className={`mb-1 flex gap-3 rounded-md border px-3 py-2.5 pr-8 transition ${active ? "border-navy bg-white shadow-sm" : "border-transparent hover:bg-white"}`}
                >
                  <span className="relative shrink-0">
                    <Avatar name={i.who.name} color={i.who.avatarColor} size={36} />
                    <span className="absolute -bottom-1 -right-1 flex h-4 w-4 items-center justify-center rounded-full bg-white text-[10px] shadow">
                      {i.kind === "reaction" ? i.emoji : i.kind === "mention" ? <span className="font-bold text-coral-700">@</span> : <span className="text-navy">↩</span>}
                    </span>
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-baseline justify-between gap-2">
                      <span className={`truncate text-[13px] ${i.read ? "font-normal" : "font-bold"}`}>
                        {!i.read && <span className="mr-1.5 inline-block h-2 w-2 rounded-full bg-coral align-middle" aria-label="Non lu" />}
                        {verb(i)}
                      </span>
                      <span className="shrink-0 text-[11.5px] text-muted"><LocalTime iso={i.at.toISOString()} mode="list" /></span>
                    </span>
                    <span className="line-clamp-2 text-[13px] text-text/85">{i.text}</span>
                    <span className="block truncate text-[11.5px] uppercase tracking-wide text-muted">{i.team} › <span className="normal-case">{i.channel}</span></span>
                  </span>
                </Link>
                <div className="absolute right-1 top-2 opacity-100 sm:opacity-0 sm:group-hover/item:opacity-100 sm:focus-within:opacity-100 [&:has([aria-expanded=true])]:opacity-100">
                  <ActivityItemMenu activityKey={i.key} read={i.read} />
                </div>
              </li>
            );
          })}
        </ul>
      </aside>
      {fil && <MarkActivityRead threadId={fil} keys={openedKeys} />}
      <section className={`${selected ? "flex" : "hidden md:flex"} min-w-0 flex-1 flex-col`}>
        {selectedConv ? (
          <ConversationPreview item={selectedConv} backHref={href(filtre)} />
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
