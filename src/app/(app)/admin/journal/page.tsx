import Link from "next/link";
import { parisDayStart } from "@/lib/status";
import { Suspense } from "react";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/session";
import { formatParis } from "@/lib/utils";
import { AUDIT_ACTIONS, AUDIT_FAMILIES } from "@/lib/audit";
import { EmptyState, PageSkeleton } from "@/components/ui";

export const metadata = { title: "Journal · Administration" };

const PAGE = 100;

/** Valeur JSON courte et lisible (avant / après). */
function show(v: Prisma.JsonValue | null): string {
  if (v === null || v === undefined) return "";
  if (typeof v === "string") return v;
  if (Array.isArray(v)) return v.map((x) => show(x)).join(", ");
  if (typeof v === "object") return Object.entries(v).map(([k, x]) => `${k} : ${show(x as Prisma.JsonValue) || "vide"}`).join(" · ");
  return String(v);
}

async function Journal({ searchParams }: { searchParams: PageProps<"/admin/journal">["searchParams"] }) {
  await requireAdmin();
  const sp = await searchParams;
  const str = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string) : "");
  const qui = str("qui");
  const type = str("type");
  const du = str("du");
  const au = str("au");
  const limit = Math.min(1000, Math.max(PAGE, Number(str("n")) || PAGE));
  const createdAt: Prisma.DateTimeFilter = {};
  // Bornes en heure de Paris (audit du 23/12/2026), pas en heure du serveur.
  const gte = parisDayStart(du);
  const lt = parisDayStart(au, 1);
  if (gte) createdAt.gte = gte;
  if (lt) createdAt.lt = lt;
  const where: Prisma.AuditLogWhereInput = {
    ...(qui ? { actorId: qui } : {}),
    ...(type ? { action: { startsWith: `${type}.` } } : {}),
    ...(createdAt.gte || createdAt.lt ? { createdAt } : {}),
  };
  const [rows, total, people] = await Promise.all([
    db.auditLog.findMany({ where, orderBy: { createdAt: "desc" }, take: limit, include: { actor: { select: { name: true } } } }),
    db.auditLog.count({ where }),
    db.user.findMany({ where: { auditLogs: { some: {} } }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
  ]);
  const sel = "input h-9 w-auto py-0 text-sm";
  const more = new URLSearchParams({ ...(qui && { qui }), ...(type && { type }), ...(du && { du }), ...(au && { au }), n: String(limit + PAGE) });

  return (
    <div className="mx-auto max-w-5xl space-y-4 p-4 sm:p-8">
      <p className="text-sm text-muted">
        Actions des administrateurs et actions sensibles des propriétaires d’équipe (suppression d’équipe ou de canal, fusion, suppression de fichiers). Lecture seule, conservé 2 ans.
      </p>
      <form action="/admin/journal" className="flex flex-wrap items-end gap-2">
        <label className="text-xs">
          <span className="mb-1 block font-semibold">Personne</span>
          <select name="qui" defaultValue={qui} className={sel}>
            <option value="">Tout le monde</option>
            {people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </label>
        <label className="text-xs">
          <span className="mb-1 block font-semibold">Type</span>
          <select name="type" defaultValue={type} className={sel}>
            <option value="">Tous</option>
            {AUDIT_FAMILIES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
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
        {(qui || type || du || au) && <Link href="/admin/journal" className="pb-2 text-sm text-navy hover:underline">Effacer</Link>}
      </form>
      {rows.length === 0 ? (
        <EmptyState title="Aucune entrée">Le journal se remplit à partir de la mise en service de cette page.</EmptyState>
      ) : (
        <div className="card overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-line text-xs text-muted">
              <tr>
                <th className="px-3 py-2 font-semibold">Date</th>
                <th className="px-3 py-2 font-semibold">Par</th>
                <th className="px-3 py-2 font-semibold">Action</th>
                <th className="px-3 py-2 font-semibold">Cible</th>
                <th className="px-3 py-2 font-semibold">Détail</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {rows.map((r) => (
                <tr key={r.id} className="align-top">
                  <td className="whitespace-nowrap px-3 py-2 text-xs text-muted">{formatParis(r.createdAt, { dateStyle: "short", timeStyle: "short" })}</td>
                  <td className="whitespace-nowrap px-3 py-2">{r.action === "auth.fail" ? "Personne non connectée" : (r.actor?.name ?? "Compte supprimé")}</td>
                  <td className="px-3 py-2">{AUDIT_ACTIONS[r.action] ?? r.action}</td>
                  {/* Échec de connexion : adresse essayée, puis adresse IP d'où vient l'essai. */}
                  <td className="px-3 py-2">{r.action === "auth.fail" ? `${r.targetId ?? "?"} (depuis ${r.targetName ?? "?"})` : (r.targetName ?? "")}</td>
                  <td className="max-w-md px-3 py-2 text-xs text-text/80">
                    {r.before !== null && <span className="block"><span className="text-muted">Avant : </span>{show(r.before)}</span>}
                    {r.after !== null && <span className="block"><span className="text-muted">Après : </span>{show(r.after)}</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {total > rows.length && (
        <p className="text-center text-sm">
          <Link href={`/admin/journal?${more}`} className="text-navy hover:underline">Afficher plus ({rows.length} sur {total})</Link>
        </p>
      )}
    </div>
  );
}

export default function Page(props: PageProps<"/admin/journal">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Journal searchParams={props.searchParams} />
    </Suspense>
  );
}
