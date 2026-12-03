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
            ["Files", files],
            ["People posting", posters.length],
          ].map(([k, v]) => (
            <div key={k} className="card p-4">
              <dt className="text-xs text-muted">{k}</dt>
              <dd className="font-display text-2xl font-bold text-ink">{v}</dd>
            </div>
          ))}
        </dl>
        <p className="text-sm text-muted">Created {channel.createdAt.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })}.</p>

        {membership ? (
          <ActionForm action={updateChannel.bind(null, channel.id)} className="card space-y-4 p-5">
            <h2 className="font-display text-lg font-bold text-ink">Channel details</h2>
            <div>
              <label className="label" htmlFor="name">Name</label>
              <input className="input" id="name" name="name" defaultValue={channel.name} required maxLength={40} />
              <p className="mt-1 text-xs text-muted">Renaming keeps the current link.</p>
            </div>
            <div>
              <label className="label" htmlFor="description">Description</label>
              <textarea className="input min-h-20" id="description" name="description" defaultValue={channel.description ?? ""} maxLength={200} />
            </div>
            <div className="flex justify-end"><SubmitButton pendingText="Saving…">Save changes</SubmitButton></div>
          </ActionForm>
        ) : (
          <div className="card p-5">
            <h2 className="font-display text-lg font-bold text-ink">About this channel</h2>
            <p className="mt-1 text-sm text-muted">{channel.description || "No description."}</p>
          </div>
        )}

        {membership?.role === "OWNER" && !channel.isDefault && (
          <div className="card flex flex-wrap items-center justify-between gap-3 border-red-200 p-5">
            <div>
              <h2 className="font-semibold text-red-800">Delete channel</h2>
              <p className="text-sm text-muted">Removes every post and file in #{channel.name}.</p>
            </div>
            <ConfirmAction action={deleteChannel.bind(null, channel.id)} confirmText={`Delete #${channel.name} with all its posts and files?`}>
              Delete channel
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
