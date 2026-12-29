import { Suspense } from "react";
import { db } from "@/lib/db";
import { addChannelMembers, deleteChannel, mergeChannel, updateChannel } from "@/lib/actions";
import { ChannelMemberRow } from "@/components/client/private-channel";
import { getChannelForUser, requireUser } from "@/lib/session";
import { liveFile } from "@/lib/channel-overview";
import { PageSkeleton } from "@/components/ui";
import { ChannelHeader } from "@/components/channel-header";
import { ActionForm, ConfirmAction, SubmitButton } from "@/components/client/forms";
import { ChannelPolicyForm } from "@/components/client/channel-policy-form";

async function About({ params }: { params: Promise<{ team: string; channel: string }> }) {
  const { team: teamSlug, channel: channelSlug } = await params;
  const user = await requireUser();
  const { team, channel, membership } = await getChannelForUser(teamSlug, channelSlug, user.id);
  const privateChannel = channel.visibility === "private";
  // Canal privé (lot C6) : pas de fusion.
  const canMerge = !channel.isDefault && !privateChannel && (membership?.role === "OWNER" || user.role === "ADMIN");
  // Toutes les lectures en une fois (audit React du 23/12/2026) : les candidats sont filtrés en mémoire.
  const [channelMembers, teamPeople, messages, files, posters, targets, roots] = await Promise.all([
    privateChannel
      ? db.channelMember.findMany({ where: { channelId: channel.id }, include: { user: { select: { id: true, name: true, title: true } } }, orderBy: [{ role: "desc" }, { user: { name: "asc" } }] })
      : Promise.resolve([]),
    privateChannel
      ? db.membership.findMany({ where: { teamId: team.id, user: { active: true } }, select: { user: { select: { id: true, name: true } } }, orderBy: { user: { name: "asc" } } })
      : Promise.resolve([]),
    db.message.count({ where: { channelId: channel.id, deletedAt: null } }),
    db.file.count({ where: { channelId: channel.id, ...liveFile } }),
    db.message.groupBy({ by: ["authorId"], where: { channelId: channel.id, deletedAt: null } }),
    canMerge
      ? db.team.findMany({
          where: user.role === "ADMIN" ? {} : { id: team.id },
          orderBy: { name: "asc" },
          include: { channels: { where: { id: { not: channel.id }, visibility: { not: "private" } }, orderBy: [{ isDefault: "desc" }, { name: "asc" }] } },
        })
      : Promise.resolve([]),
    canMerge ? db.message.count({ where: { channelId: channel.id, parentId: null, deletedAt: null } }) : 0,
  ]);
  // Suppression : ce qui disparaît en plus des publications (audit du 28/12/2026).
  const planned = membership?.role === "OWNER" ? await db.scheduledMessage.count({ where: { channelId: channel.id, sentAt: null } }) : 0;
  const lost = `${messages} message${messages > 1 ? "s" : ""}, ${files} fichier${files > 1 ? "s" : ""}${planned ? `, ${planned} publication${planned > 1 ? "s" : ""} programmée${planned > 1 ? "s" : ""} (leurs auteurs seront prévenus)` : ""}`;
  const me = channelMembers.find((m) => m.userId === user.id);
  const canManage = !!me && (me.role === "owner" || membership?.role === "OWNER");
  const inChannel = new Set(channelMembers.map((m) => m.userId));
  const candidates = canManage ? teamPeople.filter((m) => !inChannel.has(m.user.id)) : [];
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
        {privateChannel && (
          <section className="card space-y-3 p-5">
            <h2 className="flex items-center gap-1.5 font-semibold">🔒 Membres du canal privé ({channelMembers.length})</h2>
            <p className="text-xs text-muted">Seules ces personnes voient le canal, ses messages et ses fichiers. Quitter l’équipe retire aussi du canal.</p>
            <ul className="divide-y divide-line">
              {channelMembers.map((m) => (
                <ChannelMemberRow key={m.userId} channelId={channel.id} person={m.user} role={m.role} canManage={canManage} isMe={m.userId === user.id} />
              ))}
            </ul>
            {canManage && candidates.length > 0 && (
              <ActionForm action={addChannelMembers.bind(null, channel.id)} className="space-y-2 border-t border-line pt-3" resetOnOk>
                <p className="text-xs font-semibold">Ajouter des membres de l’équipe</p>
                <div className="flex max-h-40 flex-wrap gap-x-4 gap-y-1 overflow-y-auto text-sm">
                  {candidates.map((c) => (
                    <label key={c.user.id} className="flex items-center gap-1.5"><input type="checkbox" name="members" value={c.user.id} /> {c.user.name}</label>
                  ))}
                </div>
                <SubmitButton pendingText="Ajout…">Ajouter</SubmitButton>
              </ActionForm>
            )}
          </section>
        )}
        <p className="text-sm text-muted">Créé le {channel.createdAt.toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Paris" })}.</p>

        {membership?.role === "OWNER" ? (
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
            {membership && <p className="mt-2 text-xs text-muted">Seuls les propriétaires de l’équipe peuvent renommer le canal ou changer sa description.</p>}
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
              <p className="text-sm text-muted">Efface pour tout le monde : {lost}.</p>
            </div>
            <ConfirmAction action={deleteChannel.bind(null, channel.id)} confirmText={`Supprimer définitivement le canal ${channel.name} ? Vous effacez : ${lost}. Personne ne pourra les retrouver.`}>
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
