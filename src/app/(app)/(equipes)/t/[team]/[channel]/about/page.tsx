import { Suspense } from "react";
import { db } from "@/lib/db";
import { deleteChannel, mergeChannel, updateChannel } from "@/lib/actions";
import { getChannelForUser, requireUser } from "@/lib/session";
import { PageSkeleton } from "@/components/ui";
import { ChannelHeader } from "@/components/channel-header";
import { ActionForm, ConfirmAction, SubmitButton } from "@/components/client/forms";
import { ChannelPolicyForm } from "@/components/client/channel-policy-form";

async function About({ params }: { params: Promise<{ team: string; channel: string }> }) {
  const { team: teamSlug, channel: channelSlug } = await params;
  const user = await requireUser();
  const { team, channel, membership } = await getChannelForUser(teamSlug, channelSlug, user.id);
  const canMerge = !channel.isDefault && (membership?.role === "OWNER" || user.role === "ADMIN");
  const [messages, files, posters, targets] = await Promise.all([
    db.message.count({ where: { channelId: channel.id, deletedAt: null } }),
    db.file.count({ where: { channelId: channel.id } }),
    db.message.groupBy({ by: ["authorId"], where: { channelId: channel.id, deletedAt: null } }),
    canMerge
      ? db.team.findMany({
          where: user.role === "ADMIN" ? {} : { id: team.id },
          orderBy: { name: "asc" },
          include: { channels: { where: { id: { not: channel.id } }, orderBy: [{ isDefault: "desc" }, { name: "asc" }] } },
        })
      : Promise.resolve([]),
  ]);
  const roots = canMerge ? await db.message.count({ where: { channelId: channel.id, parentId: null, deletedAt: null } }) : 0;
  // L'équipe courante en premier.
  const groups = [...targets].sort((a, b) => Number(b.id === team.id) - Number(a.id === team.id)).filter((t) => t.channels.length > 0);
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
        <p className="text-sm text-muted">Créé le {channel.createdAt.toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Paris" })}.</p>

        {membership ? (
          <div id="parametres" className="scroll-mt-4"><ActionForm action={updateChannel.bind(null, channel.id)} className="card space-y-4 p-5">
            <h2 className="font-display text-lg font-bold text-ink">Paramètres du canal</h2>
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
          </ActionForm></div>
        ) : (
          <div className="card p-5">
            <h2 className="font-display text-lg font-bold text-ink">À propos de ce canal</h2>
            <p className="mt-1 text-sm text-muted">{channel.description || "Pas de description."}</p>
          </div>
        )}

        {(membership?.role === "OWNER" || user.role === "ADMIN") && <ChannelPolicyForm channelId={channel.id} postPolicy={channel.postPolicy} replyPolicy={channel.replyPolicy} />}

        {canMerge && (
          <ActionForm action={mergeChannel.bind(null, channel.id)} className="card space-y-4 border-amber-200 p-5">
            <div>
              <h2 className="font-semibold text-ink">Fusionner ce canal dans un autre</h2>
              <p className="text-sm text-muted">
                Contenu de « {channel.name} » : {roots === 0 ? "aucune publication" : roots === 1 ? "1 publication" : `${roots} publications`} et{" "}
                {files === 0 ? "aucun fichier" : files === 1 ? "1 fichier" : `${files} fichiers`}. Tout est déplacé dans le canal choisi (réponses et réactions comprises), avec la mention « Déplacé depuis « {channel.name} » ». Le canal « {channel.name} » est ensuite supprimé
                et son adresse redirige vers le nouveau canal.
              </p>
            </div>
            {groups.length === 0 ? (
              <p className="text-sm text-muted">Aucun autre canal disponible.</p>
            ) : (
              <>
                <div>
                  <label className="label" htmlFor="targetId">Canal de destination</label>
                  <select className="input" id="targetId" name="targetId" required defaultValue="">
                    <option value="" disabled>Choisir un canal…</option>
                    {groups.map((t) => (
                      <optgroup key={t.id} label={t.id === team.id ? `${t.name} (cette équipe)` : t.name}>
                        {t.channels.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                      </optgroup>
                    ))}
                  </select>
                  {user.role === "ADMIN" && groups.length > 1 && (
                    <p className="mt-1 text-xs text-muted">Vers une autre équipe : les publications et les fichiers deviennent visibles par les membres de cette équipe, et plus par ceux de « {team.name} ».</p>
                  )}
                </div>
                <label className="flex items-start gap-2 text-sm">
                  <input type="checkbox" name="confirm" className="mt-0.5 size-4 accent-coral" required />
                  <span>Je comprends que le canal « {channel.name} » sera supprimé. Cette opération ne peut pas être annulée.</span>
                </label>
                <div className="flex justify-end"><SubmitButton pendingText="Fusion en cours…">Fusionner</SubmitButton></div>
              </>
            )}
          </ActionForm>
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
