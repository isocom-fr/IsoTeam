import { Suspense } from "react";
import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/session";
import { adminDeleteGroup, adminSaveGroup } from "@/lib/admin-actions";
import { ActionForm, ConfirmAction, SubmitButton } from "@/components/client/forms";
import { PageSkeleton } from "@/components/ui";

type U = { id: string; name: string; title: string | null };

function GroupFields({ id, users, defaults }: { id: string; users: U[]; defaults?: { handle: string; name: string; members: string[] } }) {
  const chosen = new Set(defaults?.members ?? []);
  return (
    <>
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label className="label" htmlFor={`handle-${id}`}>Identifiant (après @)</label>
          <div className="flex items-center gap-1">
            <span className="text-muted">@</span>
            <input id={`handle-${id}`} name="handle" required defaultValue={defaults?.handle} placeholder="prod" pattern="[a-z0-9][a-z0-9-]{1,29}" className="input" />
          </div>
        </div>
        <div>
          <label className="label" htmlFor={`name-${id}`}>Nom affiché</label>
          <input id={`name-${id}`} name="name" required defaultValue={defaults?.name} placeholder="Atelier de production" className="input" />
        </div>
      </div>
      <fieldset>
        <legend className="label">Membres ({chosen.size})</legend>
        <div className="grid max-h-56 gap-x-4 gap-y-1 overflow-y-auto rounded-md border border-line bg-white p-2 sm:grid-cols-2">
          {users.map((u) => (
            <label key={u.id} className="flex items-center gap-2 text-sm">
              <input type="checkbox" name="userIds" value={u.id} defaultChecked={chosen.has(u.id)} />
              <span className="truncate">{u.name}{u.title && <span className="text-muted"> · {u.title}</span>}</span>
            </label>
          ))}
        </div>
      </fieldset>
    </>
  );
}

async function Groups() {
  await requireAdmin();
  const [groups, users] = await Promise.all([
    db.mentionGroup.findMany({ orderBy: { handle: "asc" }, include: { members: { select: { userId: true } } } }),
    db.user.findMany({ where: { active: true }, orderBy: { name: "asc" }, select: { id: true, name: true, title: true } }),
  ]);
  return (
    <div className="mx-auto max-w-4xl space-y-4 p-4 sm:p-8">
      <p className="text-sm text-muted">
        Un groupe se mentionne dans n’importe quel canal en tapant <strong>@</strong> suivi de son identifiant (par exemple @prod). Ses membres qui font partie de l’équipe du canal reçoivent la mention dans Activité et, selon leurs préférences, par e-mail.
        Dans tous les canaux, <strong>@canal</strong> et <strong>@équipe</strong> préviennent tous les membres de l’équipe.
      </p>
      {groups.map((g) => (
        <section key={g.id} className="card p-4" aria-label={`Groupe @${g.handle}`}>
          <h2 className="mb-3 font-semibold">@{g.handle} <span className="font-normal text-muted">· {g.name}</span></h2>
          <ActionForm action={adminSaveGroup.bind(null, g.id)} className="space-y-3">
            <GroupFields id={g.id} users={users} defaults={{ handle: g.handle, name: g.name, members: g.members.map((m) => m.userId) }} />
            <div className="flex items-center justify-end gap-2">
              <SubmitButton pendingText="…">Enregistrer</SubmitButton>
            </div>
          </ActionForm>
          <div className="mt-2 flex justify-end border-t border-line pt-2">
            <ConfirmAction action={adminDeleteGroup.bind(null, g.id)} confirmText={`Supprimer le groupe @${g.handle} ?`} className="btn btn-ghost px-2 py-1 text-xs text-red-700">Supprimer</ConfirmAction>
          </div>
        </section>
      ))}
      <section className="card p-4">
        <h2 className="mb-3 font-semibold">Nouveau groupe</h2>
        <ActionForm action={adminSaveGroup.bind(null, null)} className="space-y-3" resetOnOk>
          <GroupFields id="nouveau" users={users} />
          <div className="flex justify-end"><SubmitButton pendingText="Création…">Créer le groupe</SubmitButton></div>
        </ActionForm>
      </section>
    </div>
  );
}

export default function Page() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Groups />
    </Suspense>
  );
}
