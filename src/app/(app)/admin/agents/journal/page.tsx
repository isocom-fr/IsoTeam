import Link from "next/link";
import { parisDayStart } from "@/lib/status";
import { Suspense } from "react";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/session";
import { formatParis } from "@/lib/utils";
import { EmptyState, PageSkeleton } from "@/components/ui";

export const metadata = { title: "Journal des agents IA · Administration" };

const PAGE = 100;
const TARGET_LABELS: Record<string, string> = { channel: "canal", board: "tableau", card: "carte", user: "compte", conversation: "conversation", list: "liste", message: "message", all: "toutes les conversations et tous les canaux choisis" };

/** Noms lisibles des cibles (conversation, canal, tableau, carte, personne), sans aucun contenu de message. */
async function targetNames(rows: { targetType: string | null; targetId: string | null }[]) {
  const ids = (t: string) => [...new Set(rows.filter((r) => r.targetType === t && r.targetId).map((r) => r.targetId!))];
  const [channels, boards, cards, users, convs] = await Promise.all([
    db.channel.findMany({ where: { id: { in: ids("channel") } }, select: { id: true, name: true, team: { select: { name: true } } } }),
    db.taskBoard.findMany({ where: { id: { in: ids("board") } }, select: { id: true, name: true, project: { select: { ownerId: true } } } }),
    db.taskCard.findMany({ where: { id: { in: ids("card") } }, select: { id: true, name: true, board: { select: { project: { select: { ownerId: true } } } } } }),
    db.user.findMany({ where: { id: { in: ids("user") } }, select: { id: true, name: true } }),
    db.conversation.findMany({ where: { id: { in: ids("conversation") } }, select: { id: true, title: true, members: { select: { user: { select: { name: true } } }, take: 4 } } }),
  ]);
  const m = new Map<string, string>();
  for (const c of channels) m.set(`channel:${c.id}`, `Canal ${c.team.name} › ${c.name}`);
  // « Mes tâches » : visibles du seul propriétaire, même ici.
  for (const b of boards) m.set(`board:${b.id}`, b.project.ownerId ? "Tableau personnel" : `Tableau ${b.name}`);
  for (const c of cards) m.set(`card:${c.id}`, c.board.project.ownerId ? "Carte personnelle" : `Carte « ${c.name} »`);
  for (const u of users) m.set(`user:${u.id}`, u.name);
  for (const c of convs) m.set(`conversation:${c.id}`, `Conversation ${c.title ?? c.members.map((x) => x.user.name).join(", ")}`);
  return m;
}

async function Journal({ searchParams }: { searchParams: PageProps<"/admin/agents/journal">["searchParams"] }) {
  await requireAdmin();
  const sp = await searchParams;
  const str = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string) : "");
  const qui = str("qui");
  const du = str("du");
  const au = str("au");
  const limit = Math.min(2000, Math.max(PAGE, Number(str("n")) || PAGE));
  const createdAt: Prisma.DateTimeFilter = {};
  // Bornes en heure de Paris (audit du 23/12/2026), pas en heure du serveur.
  const gte = parisDayStart(du);
  const lt = parisDayStart(au, 1);
  if (gte) createdAt.gte = gte;
  if (lt) createdAt.lt = lt;
  const where: Prisma.McpAuditLogWhereInput = { ...(qui ? { userId: qui } : {}), ...(createdAt.gte || createdAt.lt ? { createdAt } : {}) };
  const [rows, total, people] = await Promise.all([
    db.mcpAuditLog.findMany({ where, orderBy: { createdAt: "desc" }, take: limit }),
    db.mcpAuditLog.count({ where }),
    db.user.findMany({ where: { mcpAccess: { isNot: null } }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
  ]);
  const userIds = [...new Set(rows.map((r) => r.userId))];
  const tokenIds = [...new Set(rows.map((r) => r.tokenId).filter((x): x is string => !!x))];
  const [names, tokens, targets] = await Promise.all([
    db.user.findMany({ where: { id: { in: userIds } }, select: { id: true, name: true } }),
    db.mcpToken.findMany({ where: { id: { in: tokenIds } }, select: { id: true, name: true } }),
    targetNames(rows),
  ]);
  const nameOf = new Map(names.map((u) => [u.id, u.name]));
  const tokenOf = new Map(tokens.map((t) => [t.id, t.name]));
  const sel = "input h-9 w-auto py-0 text-sm";
  const more = new URLSearchParams({ ...(qui && { qui }), ...(du && { du }), ...(au && { au }), n: String(limit + PAGE) });

  return (
    <div className="mx-auto max-w-5xl space-y-4 p-4 sm:p-8">
      <p className="text-sm text-muted">Chaque appel d’un agent : personne, jeton, outil, cible, date et résultat. Aucun contenu de message n’est conservé. Conservé 12 mois.</p>
      <form action="/admin/agents/journal" className="flex flex-wrap items-end gap-2">
        <label className="text-xs">
          <span className="mb-1 block font-semibold">Personne</span>
          <select name="qui" defaultValue={qui} className={sel}>
            <option value="">Tout le monde</option>
            {people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </label>
        <label className="text-xs">
          <span className="mb-1 block font-semibold">Du</span>
          <input type="date" name="du" defaultValue={du} className={sel} />
        </label>
        <label className="text-xs">
          <span className="mb-1 block font-semibold">Au</span>
          <input type="date" name="au" defaultValue={au} className={sel} />
        </label>
        <button className="btn btn-primary h-9">Filtrer</button>
        {(qui || du || au) && <Link href="/admin/agents/journal" className="pb-2 text-sm text-navy hover:underline">Effacer</Link>}
      </form>
      {rows.length === 0 ? (
        <EmptyState title="Aucun appel">Les appels des agents IA s’afficheront ici.</EmptyState>
      ) : (
        <div className="card overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="border-b border-line text-left text-xs text-muted">
              <tr>
                <th className="px-3 py-2 font-semibold">Date</th>
                <th className="px-3 py-2 font-semibold">Personne</th>
                <th className="px-3 py-2 font-semibold">Jeton</th>
                <th className="px-3 py-2 font-semibold">Outil</th>
                <th className="px-3 py-2 font-semibold">Cible</th>
                <th className="px-3 py-2 font-semibold">Résultat</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {rows.map((r) => (
                <tr key={r.id}>
                  <td className="whitespace-nowrap px-3 py-1.5 text-muted">{formatParis(r.createdAt, { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", second: "2-digit" })}</td>
                  <td className="px-3 py-1.5">{nameOf.get(r.userId) ?? "Compte supprimé"}</td>
                  <td className="px-3 py-1.5 text-muted">{r.tokenId ? tokenOf.get(r.tokenId) ?? r.tokenName ?? "jeton purgé" : ""}</td>
                  <td className="px-3 py-1.5"><code className="text-xs">{r.tool}</code></td>
                  <td className="px-3 py-1.5 text-muted">{r.targetType && r.targetId ? targets.get(`${r.targetType}:${r.targetId}`) ?? `${TARGET_LABELS[r.targetType] ?? "élément"} introuvable` : r.targetType ? (TARGET_LABELS[r.targetType] ?? "") : ""}</td>
                  <td className="px-3 py-1.5">{r.ok ? <span className="text-brand">Réussi</span> : <span className="text-red-700">Refusé ou échoué</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {total > rows.length && (
        <Link href={`/admin/agents/journal?${more}`} className="block text-center text-sm text-navy hover:underline">Afficher plus ({total - rows.length} restants)</Link>
      )}
    </div>
  );
}

export default function Page(props: PageProps<"/admin/agents/journal">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Journal searchParams={props.searchParams} />
    </Suspense>
  );
}
