"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { useTransition } from "@/components/client/use-safe-transition";
import { useRouter } from "next/navigation";
import { adminDeleteFiles } from "@/lib/admin-actions";
import { FileIcon } from "@/components/ui";
import { LocalTime } from "@/components/client/misc";
import { formatBytes } from "@/lib/utils";
import { errorText } from "@/lib/user-error";

type Row = { id: string; name: string; mimeType: string; size: number; sizeLabel: string; at: string; by: string; where: string; whereHref: string };
type Header = { key: string; label: string; active: boolean; dir: "asc" | "desc"; href: string };

function Th({ x, className = "" }: { x: Header; className?: string }) {
  return (
    <th className={`px-3 py-2.5 font-semibold ${className}`} aria-sort={x.active ? (x.dir === "asc" ? "ascending" : "descending") : undefined}>
      <Link href={x.href} className={`inline-flex items-center gap-1 hover:text-text ${x.active ? "text-navy" : ""}`}>
        {x.label}
        <span aria-hidden="true">{x.active ? (x.dir === "asc" ? "↑" : "↓") : ""}</span>
      </Link>
    </th>
  );
}

/** Tableau des fichiers (Administration) : tri par colonne, sélection multiple, suppression groupée. */
export function AdminFileTable({ files: rows, headers, summary }: { files: Row[]; headers: Header[]; summary: string }) {
  const [removed, setRemoved] = useState<Set<string>>(new Set());
  const files = useMemo(() => rows.filter((f) => !removed.has(f.id)), [rows, removed]);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [pending, start] = useTransition();
  const [message, setMessage] = useState<string | null>(null);
  const router = useRouter();
  const h = (k: string) => headers.find((x) => x.key === k)!;
  const ids = useMemo(() => files.map((f) => f.id), [files]);
  const visibleSel = ids.filter((id) => selected.has(id));
  const all = visibleSel.length === ids.length && ids.length > 0;
  const selSize = files.filter((f) => selected.has(f.id)).reduce((n, f) => n + f.size, 0);
  const toggle = (id: string) =>
    setSelected((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  const remove = () => {
    if (visibleSel.length === 0) return;
    if (!window.confirm(`Supprimer définitivement ${visibleSel.length} fichier${visibleSel.length > 1 ? "s" : ""} (${formatBytes(selSize)}) ? Ils disparaîtront aussi des messages.`)) return;
    start(async () => {
      try {
        const r = await adminDeleteFiles(visibleSel);
        setRemoved((s) => new Set([...s, ...visibleSel]));
        setSelected(new Set());
        setMessage(`${r.deleted} fichier${r.deleted > 1 ? "s" : ""} supprimé${r.deleted > 1 ? "s" : ""}, ${formatBytes(r.freed)} libérés.`);
        router.refresh();
      } catch (e) {
        setMessage(errorText(e, "Suppression impossible."));
      }
    });
  };
  return (
    <div className="space-y-2">
      <div className="sticky top-0 z-10 flex flex-wrap items-center gap-3 rounded-md border border-line bg-white px-3 py-2 text-sm">
        <span className="text-muted">{summary}</span>
        <span className="ml-auto flex items-center gap-3">
          {visibleSel.length > 0 && (
            <span>
              {visibleSel.length} sélectionné{visibleSel.length > 1 ? "s" : ""} · {formatBytes(selSize)}
            </span>
          )}
          {visibleSel.length > 0 && (
            <button type="button" className="btn btn-ghost" onClick={() => setSelected(new Set())}>
              Désélectionner
            </button>
          )}
          <button type="button" className="btn bg-red-700 text-white hover:bg-red-800" disabled={visibleSel.length === 0 || pending} onClick={remove}>
            {pending ? "Suppression…" : "Supprimer la sélection"}
          </button>
        </span>
      </div>
      {message && <p role="status" className="text-sm text-navy">{message}</p>}
      <div className="overflow-hidden rounded-lg border border-line bg-white">
        <table className="w-full table-fixed text-left text-sm">
          <thead className="border-b border-line bg-paper/60 text-xs uppercase tracking-wider text-muted">
            <tr>
              <th className="w-10 px-3 py-2.5">
                <input
                  type="checkbox"
                  aria-label="Tout sélectionner"
                  checked={all}
                  onChange={() => setSelected(all ? new Set() : new Set(ids))}
                  className="h-4 w-4 accent-navy"
                />
              </th>
              <Th x={h("nom")} />
              <Th x={h("emplacement")} className="hidden lg:table-cell" />
              <Th x={h("par")} className="hidden w-40 md:table-cell" />
              <Th x={h("modifie")} className="hidden w-32 sm:table-cell" />
              <Th x={h("taille")} className="w-24 text-right" />
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {files.map((f) => (
              <tr key={f.id} className={selected.has(f.id) ? "bg-navy-50" : "hover:bg-paper/60"}>
                <td className="px-3 py-2">
                  <input type="checkbox" aria-label={`Sélectionner ${f.name}`} checked={selected.has(f.id)} onChange={() => toggle(f.id)} className="h-4 w-4 accent-navy" />
                </td>
                <td className="px-3 py-2">
                  <Link href={`/files/${f.id}`} className="flex min-w-0 items-center gap-2.5 hover:text-navy">
                    <FileIcon mime={f.mimeType} name={f.name} size={28} />
                    <span className="min-w-0">
                      <span className="block truncate font-medium">{f.name}</span>
                      <span className="block truncate text-xs text-muted lg:hidden">{f.where} · {f.by}</span>
                    </span>
                  </Link>
                </td>
                <td className="hidden truncate px-3 py-2 text-muted lg:table-cell">
                  <Link href={f.whereHref} className="hover:text-navy hover:underline">{f.where}</Link>
                </td>
                <td className="hidden truncate px-3 py-2 md:table-cell">{f.by}</td>
                <td className="hidden px-3 py-2 text-muted sm:table-cell"><LocalTime iso={f.at} mode="list" /></td>
                <td className={`px-3 py-2 text-right tabular-nums ${f.size > 10 * 1024 * 1024 ? "font-semibold text-red-700" : ""}`}>{f.sizeLabel}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
