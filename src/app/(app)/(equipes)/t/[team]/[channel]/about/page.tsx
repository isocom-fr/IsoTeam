import { Suspense } from "react";
import { db } from "@/lib/db";
import { deleteChannel, updateChannel } from "@/lib/actions";
import { getChannelForUser, requireUser } from "@/lib/session";
import { PageSkeleton } from "@/components/ui";
import { ChannelHeader } from "@/components/channel-header";
import { ActionForm, ConfirmAction, SubmitButton } from "@/components/client/forms";

async function About({ params }: { params: Promise<{ team: string; channel: string }> }) {
  const { team: teamSlug, channel: channelSlug } = await params;
  const user = await requireUser();
  const { team, channel, membership } = await getChannelForUser(teamSlug, channelSlug, user.id);
  const [messages, files, posters] = await Promise.all([
    db.message.count({ where: { channelId: channel.id } }),
    db.file.count({ where: { channelId: channel.id } }),
    db.message.groupBy({ by: ["authorId"], where: { channelId: channel.id } }),
  ]);
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <ChannelHeader team={team} channel={channel} isMember={!!membership} />
      <div className="mx-auto w-full max-w-2xl space-y-6 p-4 sm:p-6">
        <dl className="grid grid-cols-3 gap-3">
          {[
            ["Messages", messages],
            ["Fichiers", files],
            ["Participants", posters.length],
          ].map(([k, v]) => (
            <div key={String(k)} className="card p-4">
              <dt className="text-xs text-muted">{k}</dt>
              <dd className="font-display text-2xl font-bold text-ink">{v}</dd>
            </div>
          ))}
        </dl>
        <p className="text-sm text-muted">Créé le {channel.createdAt.toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" })}.</p>

        {membership ? (
          <ActionForm action={updateChannel.bind(null, channel.id)} className="card space-y-4 p-5">
            <h2 className="font-display text-lg font-bold text-ink">Informations du canal</h2>
            <div>
              <label className="label" htmlFor="name">Nom</label>
              <input className="input" id="name" name="name" defaultValue={channel.name} required maxLength={40} />
              <p className="mt-1 text-xs text-muted">Renommer le canal conserve son adresse.</p>
            </div>
            <div>
              <label className="label" htmlFor="description">Description</label>
              <textarea className="input min-h-20" id="description" name="description" defaultValue={channel.description ?? ""} maxLength={200} />
            </div>
            <div className="flex justify-end"><SubmitButton pendingText="Enregistrement…">Enregistrer</SubmitButton></div>
          </ActionForm>
        ) : (
          <div className="card p-5">
            <h2 className="font-display text-lg font-bold text-ink">À propos de ce canal</h2>
            <p className="mt-1 text-sm text-muted">{channel.description || "Pas de description."}</p>
          </div>
        )}

        {membership?.role === "OWNER" && !channel.isDefault && (
          <div className="card flex flex-wrap items-center justify-between gap-3 border-red-200 p-5">
            <div>
              <h2 className="font-semibold text-red-800">Supprimer le canal</h2>
              <p className="text-sm text-muted">Supprime toutes les publications et tous les fichiers du canal.</p>
            </div>
            <ConfirmAction action={deleteChannel.bind(null, channel.id)} confirmText={`Supprimer le canal ${channel.name} avec ses publications et ses fichiers ?`}>
              Supprimer le canal
            </ConfirmAction>
          </div>
        )}
      </div>
    </div>
  );
}

export default function Page({ params }: PageProps<"/t/[team]/[channel]/about">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <About params={params} />
    </Suspense>
  );
}
